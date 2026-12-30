import Operator from '../models/Operator.js';
import Stop from '../models/Stop.js';
import Bus from '../models/Bus.js';
import Route from '../models/Route.js';
import BusService from '../models/BusService.js';
import { ensureTripsForDate } from './recurringService.js';
import { getTodayIST } from '../utils/dateUtils.js';

const buildSeatLayout = (totalSeats, layoutType = '2+2') => {
  const cols = layoutType === '2+1' ? 3 : 4;
  const rows = Math.ceil(totalSeats / cols);
  const seats = [];
  let num = 1;
  for (let r = 1; r <= rows; r++) {
    for (let c = 1; c <= cols; c++) {
      if (num > totalSeats) break;
      seats.push({
        seatNumber: `${r}${String.fromCharCode(64 + c)}`,
        row: r,
        col: c,
        deck: 'LOWER',
        type: 'SEATER'
      });
      num += 1;
    }
  }
  return { layoutType, rows, columns: cols, hasUpperDeck: false, seats };
};

const ensureBus = async ({ operatorId, registrationNumber, busType, totalSeats, amenities, layoutType = '2+2' }) => {
  let bus = await Bus.findOne({ registrationNumber });
  if (!bus) {
    bus = await Bus.create({
      operatorId,
      registrationNumber,
      busType,
      totalSeats,
      amenities,
      seatLayout: buildSeatLayout(totalSeats, layoutType),
      status: 'ACTIVE'
    });
  }
  return bus;
};

const DEFAULT_SERVICE_SPECS = [
  // Delhi -> Jaipur
  { routeCode: 'DEL-JAI-EXP', busReg: 'DL-01-AB-1024', opCode: 'DSRTC', time: '06:30', duration: 330, fare: 750, state: 'Delhi' },
  { routeCode: 'DEL-JAI-EXP', busReg: 'RJ-14-PA-3301', opCode: 'RSRTC', time: '15:30', duration: 360, fare: 890, state: 'Delhi' },
  // Chandigarh -> Delhi
  { routeCode: 'CHD-DEL-EXP', busReg: 'RJ-14-PB-4402', opCode: 'RSRTC', time: '07:15', duration: 285, fare: 550, state: 'Punjab' },
  { routeCode: 'CHD-DEL-EXP', busReg: 'DL-01-AB-1024', opCode: 'DSRTC', time: '16:45', duration: 285, fare: 620, state: 'Punjab' },
  // Amritsar -> Jalandhar -> Phagwara -> Ludhiana
  { routeCode: 'ASR-LDH-EXP', busReg: 'PB-65-AK-5501', opCode: 'PUNBUS', time: '07:30', duration: 165, fare: 320, state: 'Punjab' },
  { routeCode: 'ASR-LDH-EXP', busReg: 'PB-10-CZ-7702', opCode: 'PUNBUS', time: '12:30', duration: 165, fare: 350, state: 'Punjab' },
  { routeCode: 'ASR-LDH-EXP', busReg: 'PB-65-AK-5501', opCode: 'PUNBUS', time: '17:45', duration: 165, fare: 320, state: 'Punjab' },
  // Ludhiana -> Phagwara -> Jalandhar -> Amritsar
  { routeCode: 'LDH-ASR-EXP', busReg: 'PB-10-CZ-7702', opCode: 'PUNBUS', time: '08:15', duration: 165, fare: 350, state: 'Punjab' },
  { routeCode: 'LDH-ASR-EXP', busReg: 'PB-65-AK-5501', opCode: 'PUNBUS', time: '14:00', duration: 165, fare: 320, state: 'Punjab' },
  { routeCode: 'LDH-ASR-EXP', busReg: 'PB-10-CZ-7702', opCode: 'PUNBUS', time: '19:30', duration: 165, fare: 350, state: 'Punjab' },
  // Delhi -> Agra
  { routeCode: 'DEL-AGR-EXP', busReg: 'DL-01-CD-2048', opCode: 'DSRTC', time: '08:00', duration: 210, fare: 450, state: 'Uttar Pradesh' },
  { routeCode: 'DEL-AGR-EXP', busReg: 'DL-01-CD-2048', opCode: 'DSRTC', time: '15:30', duration: 210, fare: 480, state: 'Uttar Pradesh' },
  // Dedicated Jalandhar -> Phagwara daily year-round shuttle services
  { routeCode: 'JAL-PHG-EXP', busReg: 'PB-08-JP-8801', opCode: 'PUNBUS', time: '06:00', duration: 35, fare: 50, state: 'Punjab' },
  { routeCode: 'JAL-PHG-EXP', busReg: 'PB-08-JP-8802', opCode: 'PUNBUS', time: '09:15', duration: 35, fare: 75, state: 'Punjab' },
  { routeCode: 'JAL-PHG-EXP', busReg: 'PB-10-CZ-7702', opCode: 'PUNBUS', time: '13:00', duration: 35, fare: 95, state: 'Punjab' },
  { routeCode: 'JAL-PHG-EXP', busReg: 'PB-08-JP-8801', opCode: 'PUNBUS', time: '16:30', duration: 35, fare: 50, state: 'Punjab' },
  { routeCode: 'JAL-PHG-EXP', busReg: 'PB-08-JP-8802', opCode: 'PUNBUS', time: '20:30', duration: 35, fare: 75, state: 'Punjab' },
  // Dedicated Phagwara -> Jalandhar daily year-round shuttle services
  { routeCode: 'PHG-JAL-EXP', busReg: 'PB-08-JP-8801', opCode: 'PUNBUS', time: '06:45', duration: 35, fare: 50, state: 'Punjab' },
  { routeCode: 'PHG-JAL-EXP', busReg: 'PB-08-JP-8802', opCode: 'PUNBUS', time: '10:00', duration: 35, fare: 75, state: 'Punjab' },
  { routeCode: 'PHG-JAL-EXP', busReg: 'PB-10-CZ-7702', opCode: 'PUNBUS', time: '14:30', duration: 35, fare: 95, state: 'Punjab' },
  { routeCode: 'PHG-JAL-EXP', busReg: 'PB-08-JP-8801', opCode: 'PUNBUS', time: '17:15', duration: 35, fare: 50, state: 'Punjab' },
  { routeCode: 'PHG-JAL-EXP', busReg: 'PB-08-JP-8802', opCode: 'PUNBUS', time: '21:15', duration: 35, fare: 75, state: 'Punjab' }
];

/**
 * Idempotent startup bootstrap so deployed environments (like Render) automatically
 * have the Jalandhar ⇄ Phagwara shuttle routes/buses and all year-round repeating
 * BusService schedules without requiring a manual `npm run seed`.
 *
 * Uses `$setOnInsert` so admin edits (fare changes, pausing, etc.) are never overwritten.
 */
export const bootstrapYearRoundServices = async () => {
  const operators = await Operator.find({ status: 'ACTIVE' });
  if (operators.length === 0) {
    console.log('[Bootstrap] No active operators found yet; skipping recurring service bootstrap.');
    return { ensuredServices: 0, createdTripsToday: 0 };
  }

  const opByCode = new Map(operators.map((op) => [op.operatorCode, op]));
  const punbus = opByCode.get('PUNBUS') || operators[0];

  // Ensure Jalandhar and Phagwara stops exist (reuse existing by code or city name)
  let jalStop = await Stop.findOne({ stopCode: 'JAL-CBS' }) ||
    await Stop.findOne({ city: { $regex: /^Jalandhar$/i }, status: 'ACTIVE' });
  if (!jalStop) {
    jalStop = await Stop.create({
      name: 'Jalandhar City Bus Stand',
      city: 'Jalandhar',
      state: 'Punjab',
      stopCode: 'JAL-CBS',
      status: 'ACTIVE'
    });
  }

  let phgStop = await Stop.findOne({ stopCode: 'PHG-CBS' }) ||
    await Stop.findOne({ city: { $regex: /^Phagwara$/i }, status: 'ACTIVE' });
  if (!phgStop) {
    phgStop = await Stop.create({
      name: 'Phagwara Bus Stand',
      city: 'Phagwara',
      state: 'Punjab',
      stopCode: 'PHG-CBS',
      status: 'ACTIVE'
    });
  }

  // Ensure dedicated Jalandhar ⇄ Phagwara buses (including PUNBUS Volvo) exist
  await ensureBus({
    operatorId: punbus._id,
    registrationNumber: 'PB-10-CZ-7702',
    busType: 'Volvo Multi-Axle AC (2+2)',
    totalSeats: 40,
    amenities: ['AC', 'WiFi', 'Charging Point', 'Water Bottle', 'CCTV']
  });
  await ensureBus({
    operatorId: punbus._id,
    registrationNumber: 'PB-08-JP-8801',
    busType: 'Deluxe Express (2+2)',
    totalSeats: 44,
    amenities: ['First Aid', 'Emergency Hammer', 'Reading Light']
  });
  await ensureBus({
    operatorId: punbus._id,
    registrationNumber: 'PB-08-JP-8802',
    busType: 'AC Seater (2+2)',
    totalSeats: 40,
    amenities: ['AC', 'Charging Point', 'Water Bottle', 'CCTV']
  });

  // Ensure dedicated Jalandhar ⇄ Phagwara routes exist
  const directRoutes = [
    {
      routeCode: 'JAL-PHG-EXP',
      routeName: 'Jalandhar (Central) to Phagwara (Bus Stand)',
      totalDistance: 22,
      estimatedDuration: '0h 35m',
      stops: [
        { stopId: jalStop._id, stopOrder: 1, distanceKm: 0, timeOffsetMinutes: 0 },
        { stopId: phgStop._id, stopOrder: 2, distanceKm: 22, timeOffsetMinutes: 35 }
      ]
    },
    {
      routeCode: 'PHG-JAL-EXP',
      routeName: 'Phagwara (Bus Stand) to Jalandhar (Central)',
      totalDistance: 22,
      estimatedDuration: '0h 35m',
      stops: [
        { stopId: phgStop._id, stopOrder: 1, distanceKm: 0, timeOffsetMinutes: 0 },
        { stopId: jalStop._id, stopOrder: 2, distanceKm: 22, timeOffsetMinutes: 35 }
      ]
    }
  ];

  for (const r of directRoutes) {
    await Route.updateOne(
      { routeCode: r.routeCode },
      { $setOnInsert: { ...r, status: 'ACTIVE' } },
      { upsert: true }
    );
  }

  // Load current routes & buses for service linking
  const [routes, buses] = await Promise.all([
    Route.find({ status: 'ACTIVE' }),
    Bus.find({ status: 'ACTIVE' })
  ]);
  const routeByCode = new Map(routes.map((r) => [r.routeCode, r]));
  const busByReg = new Map(buses.map((b) => [b.registrationNumber, b]));

  let ensuredServices = 0;
  for (const spec of DEFAULT_SERVICE_SPECS) {
    const route = routeByCode.get(spec.routeCode);
    const bus = busByReg.get(spec.busReg);
    const op = opByCode.get(spec.opCode);
    if (!route || !bus || !op) continue;

    const serviceCode = `${spec.routeCode}-${spec.time.replace(':', '')}`;
    const res = await BusService.updateOne(
      { serviceCode },
      {
        $setOnInsert: {
          serviceCode,
          routeId: route._id,
          busId: bus._id,
          operatorId: op._id,
          departureTimeIST: spec.time,
          durationMinutes: spec.duration,
          baseFare: spec.fare,
          state: spec.state,
          daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
          validMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
          repeatsYearly: true,
          status: 'ACTIVE'
        }
      },
      { upsert: true }
    );
    if (res.upsertedCount > 0) ensuredServices += 1;
  }

  // Ensure today's trips are immediately ready
  const todayIST = getTodayIST();
  const createdTripsToday = await ensureTripsForDate(todayIST);

  console.log(
    `[Bootstrap] Recurring year-round services ready (added ${ensuredServices} missing service(s), created ${createdTripsToday} trip(s) for ${todayIST}).`
  );
  return { ensuredServices, createdTripsToday };
};
