import BusService from '../models/BusService.js';
import Trip from '../models/Trip.js';
import SeatInventory from '../models/SeatInventory.js';
import { SEAT_STATUS } from '../config/constants.js';
import {
  isValidDateString,
  getTodayIST,
  getISTDateParts,
  buildISTDateTime,
  addDaysToDateString
} from '../utils/dateUtils.js';

/**
 * Determines whether a recurring BusService operates on a given IST date (YYYY-MM-DD).
 * Because schedules match weekday + month (not a fixed calendar year), services with
 * `repeatsYearly: true` run continuously year-round and automatically repeat every year.
 */
export const doesServiceRunOnDate = (service, dateStr) => {
  if (!service || service.status !== 'ACTIVE') return false;
  if (!isValidDateString(dateStr)) return false;

  // Non-repeating services only match their creation calendar year
  const { year, month, dayOfWeek } = getISTDateParts(dateStr);
  if (service.repeatsYearly === false && service.createdAt) {
    const createdYear = new Date(service.createdAt).getUTCFullYear();
    if (year !== createdYear) return false;
  }

  const days = Array.isArray(service.daysOfWeek) && service.daysOfWeek.length > 0
    ? service.daysOfWeek
    : [0, 1, 2, 3, 4, 5, 6];
  const months = Array.isArray(service.validMonths) && service.validMonths.length > 0
    ? service.validMonths
    : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

  return days.includes(dayOfWeek) && months.includes(month);
};

/**
 * Ensures SeatInventory rows exist for all seats on a bus for a given trip without
 * disturbing any seats that are already BOOKED.
 */
export const ensureSeatInventoryForTrip = async (tripId, busDoc) => {
  const busSeats = busDoc?.seatLayout?.seats || [];
  if (busSeats.length === 0) return;

  const ops = busSeats.map((st) => ({
    updateOne: {
      filter: { tripId, seatNumber: st.seatNumber },
      update: {
        $setOnInsert: {
          tripId,
          seatNumber: st.seatNumber,
          status: SEAT_STATUS.AVAILABLE,
          bookingId: null
        }
      },
      upsert: true
    }
  }));

  await SeatInventory.bulkWrite(ops, { ordered: false });
};

/**
 * Idempotently materializes a Trip document (plus its SeatInventory) for a single
 * recurring BusService on a specific IST date (YYYY-MM-DD).
 */
export const materializeTripForServiceDate = async (service, dateStr) => {
  const departureAt = buildISTDateTime(dateStr, service.departureTimeIST);
  const arrivalAt = new Date(departureAt.getTime() + service.durationMinutes * 60 * 1000);

  const routeId = service.routeId?._id || service.routeId;
  const busDoc = service.busId?.seatLayout ? service.busId : null;
  const busId = service.busId?._id || service.busId;
  const operatorId = service.operatorId?._id || service.operatorId;

  // 1. Check if a trip for this service + date already exists (even if CANCELLED by admin)
  let trip = await Trip.findOne({
    serviceId: service._id,
    serviceDateIST: dateStr
  });

  if (trip) {
    return { trip, created: false };
  }

  // 2. Reuse a matching legacy/manually-created trip on the same route, bus, and departure time
  trip = await Trip.findOne({
    routeId,
    busId,
    departureAt
  });

  if (trip) {
    if (!trip.serviceId) {
      trip.serviceId = service._id;
      trip.serviceDateIST = dateStr;
      if (!trip.state && service.state) trip.state = service.state;
      try {
        await trip.save();
      } catch (err) {
        if (err.code !== 11000) throw err;
      }
    }
    return { trip, created: false };
  }

  // 3. Create a fresh Trip instance atomically (handle concurrent search race via unique partial index)
  let created = false;
  try {
    trip = await Trip.create({
      routeId,
      busId,
      operatorId,
      departureAt,
      arrivalAt,
      baseFare: service.baseFare,
      currency: service.currency || 'INR',
      state: service.state || '',
      status: 'SCHEDULED',
      serviceId: service._id,
      serviceDateIST: dateStr
    });
    created = true;
  } catch (err) {
    if (err.code === 11000) {
      trip = await Trip.findOne({ serviceId: service._id, serviceDateIST: dateStr });
      if (!trip) throw err;
    } else {
      throw err;
    }
  }

  if (created && busDoc) {
    await ensureSeatInventoryForTrip(trip._id, busDoc);
  }

  return { trip, created };
};

/**
 * Ensures Trip instances exist for all ACTIVE recurring BusServices operating on `dateStr` (IST).
 * Runs quickly using a single batch lookup for already-materialized trips.
 * Does not generate fabricated trips for dates prior to today (IST).
 */
export const ensureTripsForDate = async (dateStr) => {
  if (!isValidDateString(dateStr)) return 0;

  const todayIST = getTodayIST();
  if (dateStr < todayIST) return 0;

  const activeServices = await BusService.find({ status: 'ACTIVE' })
    .populate('routeId', 'status')
    .populate('busId', 'status totalSeats seatLayout')
    .populate('operatorId', 'status');

  if (activeServices.length === 0) return 0;

  const eligibleServices = activeServices.filter((svc) => {
    if (!svc.routeId || !svc.busId || !svc.operatorId) return false;
    if (svc.routeId.status === 'INACTIVE') return false;
    if (svc.busId.status === 'INACTIVE' || svc.operatorId.status === 'INACTIVE') return false;
    return doesServiceRunOnDate(svc, dateStr);
  });

  if (eligibleServices.length === 0) return 0;

  // Skip services that already have a Trip materialized for this date
  const existing = await Trip.find({
    serviceId: { $in: eligibleServices.map((s) => s._id) },
    serviceDateIST: dateStr
  })
    .select('serviceId')
    .lean();

  const existingSet = new Set(existing.map((e) => e.serviceId.toString()));
  const missingServices = eligibleServices.filter((s) => !existingSet.has(s._id.toString()));

  if (missingServices.length === 0) return 0;

  let createdCount = 0;
  for (const svc of missingServices) {
    const result = await materializeTripForServiceDate(svc, dateStr);
    if (result.created) createdCount += 1;
  }

  return createdCount;
};

/**
 * Pre-materializes recurring trips for `days` starting from `startDateStr` (default today IST).
 */
export const ensureTripsForRange = async (startDateStr = getTodayIST(), days = 30) => {
  let totalCreated = 0;
  for (let offset = 0; offset < days; offset++) {
    const dateStr = addDaysToDateString(startDateStr, offset);
    totalCreated += await ensureTripsForDate(dateStr);
  }
  return totalCreated;
};
