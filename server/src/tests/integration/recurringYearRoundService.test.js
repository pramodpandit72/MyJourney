import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../../app.js';
import { setupTestDB } from '../setup.js';
import Operator from '../../models/Operator.js';
import Bus from '../../models/Bus.js';
import Stop from '../../models/Stop.js';
import Route from '../../models/Route.js';
import BusService from '../../models/BusService.js';
import Trip from '../../models/Trip.js';
import User from '../../models/User.js';
import SeatInventory from '../../models/SeatInventory.js';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { USER_ROLES, VERIFICATION_STATUS, SEAT_STATUS } from '../../config/constants.js';
import { bootstrapYearRoundServices } from '../../services/bootstrapServices.js';

const signToken = (user) =>
  jwt.sign(
    { id: user._id, role: user.role },
    process.env.JWT_SECRET || 'super-secret-jwt-key-change-in-production-min-32-chars',
    { expiresIn: '1h' }
  );

describe('Integration Tests: Year-Round Repeating Bus Services', () => {
  setupTestDB();

  let op, bus, s1, s2, route, service, customerToken, adminToken;

  beforeEach(async () => {
    op = await Operator.create({
      name: 'National Express RTC',
      operatorCode: 'NERTC',
      contactEmail: 'ops@nertc.example.com',
      phone: '+91-11-22334455',
      status: 'ACTIVE'
    });

    bus = await Bus.create({
      operatorId: op._id,
      registrationNumber: 'DL-01-YEAR-01',
      busType: 'Volvo Multi-Axle AC (2+2)',
      totalSeats: 4,
      amenities: ['WiFi', 'AC'],
      status: 'ACTIVE',
      seatLayout: {
        layoutType: '2+2',
        rows: 1,
        columns: 4,
        seats: [
          { seatNumber: '1A', row: 1, col: 1 },
          { seatNumber: '1B', row: 1, col: 2 },
          { seatNumber: '1C', row: 1, col: 3 },
          { seatNumber: '1D', row: 1, col: 4 }
        ]
      }
    });

    s1 = await Stop.create({ name: 'Kashmere Gate', city: 'Delhi', state: 'Delhi', stopCode: 'DEL-KG-Y' });
    s2 = await Stop.create({ name: 'Sindhi Camp', city: 'Jaipur', state: 'Rajasthan', stopCode: 'JAI-SC-Y' });

    route = await Route.create({
      routeName: 'Delhi to Jaipur Year-Round Express',
      routeCode: 'DEL-JAI-YR',
      totalDistance: 270,
      estimatedDuration: '5h 30m',
      status: 'ACTIVE',
      stops: [
        { stopId: s1._id, stopOrder: 1, distanceKm: 0, timeOffsetMinutes: 0 },
        { stopId: s2._id, stopOrder: 2, distanceKm: 270, timeOffsetMinutes: 330 }
      ]
    });

    service = await BusService.create({
      serviceCode: 'DEL-JAI-0630',
      routeId: route._id,
      busId: bus._id,
      operatorId: op._id,
      departureTimeIST: '06:30',
      durationMinutes: 330,
      baseFare: 750,
      state: 'Delhi',
      daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
      validMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
      repeatsYearly: true,
      status: 'ACTIVE'
    });

    const passwordHash = await bcrypt.hash('TestPass@123', 10);
    const customer = await User.create({
      name: 'Test Traveler',
      email: 'traveler.yr@example.com',
      passwordHash,
      role: USER_ROLES.CUSTOMER,
      assignedState: 'ALL'
    });
    const admin = await User.create({
      name: 'Super Admin',
      email: 'super.yr@example.com',
      passwordHash,
      role: USER_ROLES.ADMIN,
      assignedState: 'ALL',
      verificationStatus: VERIFICATION_STATUS.VERIFIED
    });

    customerToken = signToken(customer);
    adminToken = signToken(admin);
  });

  it('returns trips for ANY future date across multiple years including leap days', async () => {
    const dates = ['2027-01-01', '2027-12-31', '2028-02-29', '2029-07-14'];

    for (const travelDate of dates) {
      const res = await request(app).get(
        `/api/v1/trips?originStopId=${s1._id}&destinationStopId=${s2._id}&travelDate=${travelDate}`
      );
      expect(res.status).toBe(200);
      expect(res.body.data.trips.length).toBe(1);
      const trip = res.body.data.trips[0];
      expect(trip.isYearRoundService).toBe(true);
      expect(trip.repeatsYearly).toBe(true);
      expect(trip.serviceCode).toBe('DEL-JAI-0630');
      expect(trip.availableSeatsCount).toBe(4);
      expect(trip.departureAt).toContain('T01:00:00.000Z'); // 06:30 IST = 01:00 UTC
    }
  });

  it('is idempotent under concurrent searches for the same future date (no duplicate trips)', async () => {
    const travelDate = '2028-08-15';
    const [r1, r2, r3] = await Promise.all([
      request(app).get(`/api/v1/trips?originStopId=${s1._id}&destinationStopId=${s2._id}&travelDate=${travelDate}`),
      request(app).get(`/api/v1/trips?originStopId=${s1._id}&destinationStopId=${s2._id}&travelDate=${travelDate}`),
      request(app).get(`/api/v1/trips?originStopId=${s1._id}&destinationStopId=${s2._id}&travelDate=${travelDate}`)
    ]);

    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(r3.status).toBe(200);
    expect(r1.body.data.trips.length).toBe(1);
    expect(r2.body.data.trips.length).toBe(1);
    expect(r3.body.data.trips.length).toBe(1);

    const dbTrips = await Trip.find({ serviceId: service._id, serviceDateIST: travelDate });
    expect(dbTrips.length).toBe(1);
  });

  it('allows full seat inspection and booking on an auto-materialized leap day trip', async () => {
    const travelDate = '2028-02-29';
    const searchRes = await request(app).get(
      `/api/v1/trips?originStopId=${s1._id}&destinationStopId=${s2._id}&travelDate=${travelDate}`
    );
    const tripId = searchRes.body.data.trips[0]._id;

    // SeatInventory should be seeded automatically
    const invCount = await SeatInventory.countDocuments({ tripId, status: SEAT_STATUS.AVAILABLE });
    expect(invCount).toBe(4);

    const bookRes = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        tripId,
        boardingStopId: s1._id.toString(),
        droppingStopId: s2._id.toString(),
        passengers: [{ name: 'Test Traveler', age: 28, gender: 'MALE', seatNumber: '1A' }],
        seatNumbers: ['1A']
      });
    expect(bookRes.status).toBe(201);

    const reSearch = await request(app).get(
      `/api/v1/trips?originStopId=${s1._id}&destinationStopId=${s2._id}&travelDate=${travelDate}`
    );
    expect(reSearch.body.data.trips[0].availableSeatsCount).toBe(3);
  });

  it('does not recreate a trip that an admin explicitly cancelled for a specific date', async () => {
    const travelDate = '2027-05-10';
    const firstRes = await request(app).get(`/api/v1/trips?travelDate=${travelDate}`);
    const tripId = firstRes.body.data.trips[0]._id;

    await Trip.findByIdAndUpdate(tripId, { status: 'CANCELLED' });

    const secondRes = await request(app).get(`/api/v1/trips?travelDate=${travelDate}`);
    expect(secondRes.status).toBe(200);
    expect(secondRes.body.data.trips.length).toBe(0);

    const allTripsForDate = await Trip.find({ serviceId: service._id, serviceDateIST: travelDate });
    expect(allTripsForDate.length).toBe(1);
    expect(allTripsForDate[0].status).toBe('CANCELLED');
  });

  it('rejects invalid calendar dates like 2026-02-31 with 400 INVALID_DATE', async () => {
    const res = await request(app).get('/api/v1/trips?travelDate=2026-02-31');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_DATE');
  });

  it('supports public listing and admin CRUD for year-round recurring services', async () => {
    const pubRes = await request(app).get('/api/v1/services');
    expect(pubRes.status).toBe(200);
    expect(pubRes.body.data.services.length).toBe(1);

    const createRes = await request(app)
      .post('/api/v1/admin/services')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        serviceCode: 'DEL-JAI-2100',
        routeId: route._id.toString(),
        busId: bus._id.toString(),
        operatorId: op._id.toString(),
        departureTimeIST: '21:00',
        durationMinutes: 330,
        baseFare: 820,
        repeatsYearly: true
      });
    expect(createRes.status).toBe(201);

    const searchRes = await request(app).get('/api/v1/trips?travelDate=2028-11-20');
    expect(searchRes.body.data.trips.length).toBe(2);

    // Pause the new service and verify it stops generating on new unmaterialized dates
    const newSvcId = createRes.body.data.service._id;
    const pauseRes = await request(app)
      .put(`/api/v1/admin/services/${newSvcId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'PAUSED' });
    expect(pauseRes.status).toBe(200);

    const afterPauseRes = await request(app).get('/api/v1/trips?travelDate=2028-11-21');
    expect(afterPauseRes.body.data.trips.length).toBe(1);
    expect(afterPauseRes.body.data.trips[0].serviceCode).toBe('DEL-JAI-0630');

    // Delete the paused service
    const delRes = await request(app)
      .delete(`/api/v1/admin/services/${newSvcId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(delRes.status).toBe(200);
  });

  it('bootstrapYearRoundServices populates Jalandhar <-> Phagwara on legacy DB without overwriting admin edits', async () => {
    // Simulate production Atlas state: PUNBUS operator + Jalandhar/Phagwara stops exist, no JAL-PHG-EXP services yet
    await Operator.create({
      name: 'Punjab State Roadways (PUNBUS)',
      operatorCode: 'PUNBUS',
      contactEmail: 'punbus.test@example.com',
      phone: '+91-172-2700001',
      status: 'ACTIVE'
    });
    await Stop.create({ name: 'Jalandhar City Bus Stand', city: 'Jalandhar', state: 'Punjab', stopCode: 'JAL-CBS', status: 'ACTIVE' });
    await Stop.create({ name: 'Phagwara Bus Stand', city: 'Phagwara', state: 'Punjab', stopCode: 'PHG-CBS', status: 'ACTIVE' });

    await bootstrapYearRoundServices();

    const searchJalPhg = await request(app).get(
      '/api/v1/trips?originQuery=Jalandhar&destinationQuery=Phagwara&travelDate=2026-12-30&passengers=1'
    );
    expect(searchJalPhg.status).toBe(200);
    expect(searchJalPhg.body.data.trips.length).toBe(5);
    expect(searchJalPhg.body.data.trips.every((t) => t.isYearRoundService && t.availableSeatsCount > 0)).toBe(true);

    const searchPhgJal = await request(app).get(
      '/api/v1/trips?originQuery=Phagwara&destinationQuery=Jalandhar&travelDate=2027-06-15&passengers=1'
    );
    expect(searchPhgJal.status).toBe(200);
    expect(searchPhgJal.body.data.trips.length).toBe(5);

    // Admin pauses one service and edits fare; re-running bootstrap must preserve admin changes
    await BusService.updateOne(
      { serviceCode: 'JAL-PHG-EXP-0600' },
      { $set: { status: 'PAUSED', baseFare: 120 } }
    );
    await bootstrapYearRoundServices();
    const preserved = await BusService.findOne({ serviceCode: 'JAL-PHG-EXP-0600' });
    expect(preserved.status).toBe('PAUSED');
    expect(preserved.baseFare).toBe(120);
  });
});
