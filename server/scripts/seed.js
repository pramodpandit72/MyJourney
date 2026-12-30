import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import User from '../src/models/User.js';
import Operator from '../src/models/Operator.js';
import Bus from '../src/models/Bus.js';
import Stop from '../src/models/Stop.js';
import Route from '../src/models/Route.js';
import Trip from '../src/models/Trip.js';
import BusService from '../src/models/BusService.js';
import SeatInventory from '../src/models/SeatInventory.js';
import Booking from '../src/models/Booking.js';
import MyJourney from '../src/models/MyJourney.js';
import CancellationPolicy from '../src/models/CancellationPolicy.js';
import { USER_ROLES, BOOKING_STATUS, SEAT_STATUS, PAYMENT_STATUS, VERIFICATION_STATUS } from '../src/config/constants.js';
import { materializeTripForServiceDate } from '../src/services/recurringService.js';
import { getTodayIST, addDaysToDateString } from '../src/utils/dateUtils.js';

const SEED_PASSWORD = process.env.DEMO_SEED_PASSWORD || 'Password@123';

const generateSeats = (totalSeats, layoutType = '2+2') => {
  const seats = [];
  const cols = layoutType === '2+1' ? 3 : 4;
  const rows = Math.ceil(totalSeats / cols);
  let current = 1;
  for (let r = 1; r <= rows; r++) {
    for (let c = 1; c <= cols; c++) {
      if (current > totalSeats) break;
      const colLetter = String.fromCharCode(64 + c);
      seats.push({
        seatNumber: `${r}${colLetter}`,
        row: r,
        col: c,
        deck: 'LOWER',
        type: layoutType.includes('Sleeper') ? 'SLEEPER' : 'SEATER'
      });
      current++;
    }
  }
  return { rows, columns: cols, layoutType, seats };
};

export const runSeed = async (mongoUri = process.env.MONGODB_URI) => {
  try {
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(mongoUri, { dbName: 'myjourney' });
    }
    console.log('[Seed] Connected to database. Preparing seed data...');

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(SEED_PASSWORD, salt);

    // 1. Cancellation Policy
    let policy = await CancellationPolicy.findOne({ active: true });
    if (!policy) {
      policy = await CancellationPolicy.create({
        policyName: 'Official State Transport Cancellation Policy',
        refundTiers: [
          { minHoursBeforeDeparture: 24, refundPercentage: 100 },
          { minHoursBeforeDeparture: 6, refundPercentage: 50 },
          { minHoursBeforeDeparture: 0, refundPercentage: 0 }
        ],
        active: true
      });
      console.log('[Seed] Cancellation policy created.');
    }

    // 2. Operators
    const operatorsData = [
      {
        name: 'Delhi State Road Transport Corporation (DSRTC)',
        operatorCode: 'DSRTC',
        contactEmail: 'dsrtc.ops@myjourney.in',
        phone: '+91-11-23860255',
        address: 'ISBT Kashmere Gate, New Delhi',
        status: 'ACTIVE'
      },
      {
        name: 'Rajasthan State Road Transport Corporation (RSRTC)',
        operatorCode: 'RSRTC',
        contactEmail: 'rsrtc.ops@myjourney.in',
        phone: '+91-141-2200388',
        address: 'Parivahan Marg, Chomu House, Jaipur',
        status: 'ACTIVE'
      },
      {
        name: 'Punjab State Roadways (PUNBUS)',
        operatorCode: 'PUNBUS',
        contactEmail: 'punbus.ops@myjourney.in',
        phone: '+91-172-2704255',
        address: 'Sector 17, Chandigarh',
        status: 'ACTIVE'
      }
    ];

    const operatorDocs = [];
    for (const op of operatorsData) {
      let doc = await Operator.findOne({ operatorCode: op.operatorCode });
      if (!doc) {
        doc = await Operator.create(op);
      }
      operatorDocs.push(doc);
    }
    console.log(`[Seed] ${operatorDocs.length} Operators verified/seeded.`);

    // 3. Users (Super Admin, State Admins, Operators, Customer)
    const usersData = [
      {
        name: 'Chief Transport Administrator (All States)',
        email: 'nwdpramod12305901@gmail.com',
        passwordHash: await bcrypt.hash('@123Prazapati', 10),
        role: USER_ROLES.ADMIN,
        assignedState: 'ALL',
        verificationStatus: VERIFICATION_STATUS.VERIFIED,
        phone: '+91-9876543210'
      },
      {
        name: 'Punjab State Admin (PUNBUS / PRTC)',
        email: 'admin.punjab@myjourney.in',
        passwordHash,
        role: USER_ROLES.ADMIN,
        assignedState: 'Punjab',
        phone: '+91-9876543220'
      },
      {
        name: 'Delhi State Admin (DTC / ISBT)',
        email: 'admin.delhi@myjourney.in',
        passwordHash,
        role: USER_ROLES.ADMIN,
        assignedState: 'Delhi',
        phone: '+91-9876543221'
      },
      {
        name: 'Rajasthan State Admin (RSRTC)',
        email: 'admin.rajasthan@myjourney.in',
        passwordHash,
        role: USER_ROLES.ADMIN,
        assignedState: 'Rajasthan',
        phone: '+91-9876543222'
      },
      {
        name: 'Haryana State Admin (Haryana Roadways)',
        email: 'admin.haryana@myjourney.in',
        passwordHash,
        role: USER_ROLES.ADMIN,
        assignedState: 'Haryana',
        phone: '+91-9876543223'
      },
      {
        name: 'Uttar Pradesh State Admin (UPSRTC)',
        email: 'admin.up@myjourney.in',
        passwordHash,
        role: USER_ROLES.ADMIN,
        assignedState: 'Uttar Pradesh',
        phone: '+91-9876543224'
      },
      {
        name: 'Delhi Fleet Manager',
        email: 'operator.delhi@myjourney.in',
        legacyEmail: 'operator.delhi@yatrasetu.gov.in',
        passwordHash,
        role: USER_ROLES.OPERATOR,
        operatorId: operatorDocs[0]._id,
        phone: '+91-9876543211'
      },
      {
        name: 'Jaipur Depot Officer',
        email: 'operator.jaipur@myjourney.in',
        legacyEmail: 'operator.jaipur@yatrasetu.gov.in',
        passwordHash,
        role: USER_ROLES.OPERATOR,
        operatorId: operatorDocs[1]._id,
        phone: '+91-9876543212'
      },
      {
        name: 'Vikram Sharma (Passenger)',
        email: 'customer@myjourney.in',
        legacyEmail: 'customer@yatrasetu.gov.in',
        passwordHash,
        role: USER_ROLES.CUSTOMER,
        phone: '+91-9876543213'
      }
    ];

    const userDocs = [];
    for (const u of usersData) {
      const { legacyEmail, ...userFields } = u;
      let doc = await User.findOne({ email: u.email });
      if (!doc && legacyEmail) {
        doc = await User.findOneAndUpdate(
          { email: legacyEmail },
          { $set: { email: u.email } },
          { new: true }
        );
      }
      if (!doc) {
        doc = await User.create(userFields);
      } else {
        doc.assignedState = userFields.assignedState || 'ALL';
        doc.name = userFields.name;
        doc.role = userFields.role;
        doc.passwordHash = userFields.passwordHash || passwordHash;
        await doc.save();
      }
      userDocs.push(doc);
    }
    console.log(`[Seed] ${userDocs.length} Users verified/seeded (Super Admin + State Admins + Operators + Passenger).`);

    // 4. Stops
    const stopsData = [
      { name: 'Kashmere Gate ISBT', city: 'Delhi', state: 'Delhi', stopCode: 'DEL-KG' },
      { name: 'Sarai Kale Khan ISBT', city: 'Delhi', state: 'Delhi', stopCode: 'DEL-SKK' },
      { name: 'IFFCO Chowk', city: 'Gurgaon', state: 'Haryana', stopCode: 'GUR-IFF' },
      { name: 'Behror Midway', city: 'Behror', state: 'Rajasthan', stopCode: 'BEH-MID' },
      { name: 'Sindhi Camp Central Bus Stand', city: 'Jaipur', state: 'Rajasthan', stopCode: 'JAI-SC' },
      { name: 'Narayan Singh Circle', city: 'Jaipur', state: 'Rajasthan', stopCode: 'JAI-NSC' },
      { name: 'ISBT Sector 43', city: 'Chandigarh', state: 'Punjab & Haryana', stopCode: 'CHD-43' },
      { name: 'Ambala Cantt Junction', city: 'Ambala', state: 'Haryana', stopCode: 'AMB-CNT' },
      { name: 'Panipat Toll Terminal', city: 'Panipat', state: 'Haryana', stopCode: 'PAN-TL' },
      { name: 'Ludhiana Central Bus Stand', city: 'Ludhiana', state: 'Punjab', stopCode: 'LDH-CBS' },
      { name: 'Amritsar ISBT (Near Golden Temple)', city: 'Amritsar', state: 'Punjab', stopCode: 'ASR-ISBT' },
      { name: 'Jalandhar City Bus Stand', city: 'Jalandhar', state: 'Punjab', stopCode: 'JAL-CBS' },
      { name: 'Phagwara Bus Stand', city: 'Phagwara', state: 'Punjab', stopCode: 'PHG-CBS' },
      { name: 'Idgah Bus Stand', city: 'Agra', state: 'Uttar Pradesh', stopCode: 'AGR-IDG' }
    ];

    const stopMap = new Map();
    for (const s of stopsData) {
      let doc = await Stop.findOne({ stopCode: s.stopCode });
      if (!doc) {
        doc = await Stop.create(s);
      }
      stopMap.set(s.stopCode, doc);
    }
    console.log(`[Seed] ${stopMap.size} Stops verified/seeded.`);

    // 5. Buses
    const busesData = [
      {
        operatorId: operatorDocs[0]._id,
        registrationNumber: 'DL-01-AB-1024',
        busType: 'Volvo Multi-Axle AC (2+2)',
        totalSeats: 40,
        amenities: ['AC', 'WiFi', 'Charging Point', 'Emergency Hammer', 'Water Bottle', 'CCTV'],
        seatLayoutType: '2+2'
      },
      {
        operatorId: operatorDocs[0]._id,
        registrationNumber: 'DL-01-CD-2048',
        busType: 'Deluxe Express (2+2)',
        totalSeats: 44,
        amenities: ['Emergency Hammer', 'First Aid', 'Reading Light'],
        seatLayoutType: '2+2'
      },
      {
        operatorId: operatorDocs[1]._id,
        registrationNumber: 'RJ-14-PA-3301',
        busType: 'AC Sleeper (2+1)',
        totalSeats: 30,
        amenities: ['AC', 'Blanket', 'Pillow', 'Charging Point', 'Reading Light'],
        seatLayoutType: '2+1'
      },
      {
        operatorId: operatorDocs[1]._id,
        registrationNumber: 'RJ-14-PB-4402',
        busType: 'Volvo Multi-Axle AC (2+2)',
        totalSeats: 40,
        amenities: ['AC', 'WiFi', 'Blanket', 'Water Bottle', 'GPS Tracking'],
        seatLayoutType: '2+2'
      },
      {
        operatorId: operatorDocs[2]._id,
        registrationNumber: 'PB-65-AK-5501',
        busType: 'AC Seater (2+2)',
        totalSeats: 40,
        amenities: ['AC', 'Charging Point', 'Water Bottle'],
        seatLayoutType: '2+2'
      },
      {
        operatorId: operatorDocs[2]._id,
        registrationNumber: 'PB-10-CZ-7702',
        busType: 'Volvo Multi-Axle AC (2+2)',
        totalSeats: 40,
        amenities: ['AC', 'WiFi', 'Charging Point', 'Water Bottle', 'CCTV'],
        seatLayoutType: '2+2'
      },
      {
        operatorId: operatorDocs[2]._id,
        registrationNumber: 'PB-08-JP-8801',
        busType: 'Deluxe Express (2+2)',
        totalSeats: 44,
        amenities: ['First Aid', 'Emergency Hammer', 'Reading Light'],
        seatLayoutType: '2+2'
      },
      {
        operatorId: operatorDocs[2]._id,
        registrationNumber: 'PB-08-JP-8802',
        busType: 'AC Seater (2+2)',
        totalSeats: 40,
        amenities: ['AC', 'Charging Point', 'Water Bottle', 'CCTV'],
        seatLayoutType: '2+2'
      }
    ];

    const busDocs = [];
    for (const b of busesData) {
      let doc = await Bus.findOne({ registrationNumber: b.registrationNumber });
      if (!doc) {
        const layout = generateSeats(b.totalSeats, b.seatLayoutType);
        doc = await Bus.create({
          operatorId: b.operatorId,
          registrationNumber: b.registrationNumber,
          busType: b.busType,
          totalSeats: b.totalSeats,
          amenities: b.amenities,
          seatLayout: layout,
          status: 'ACTIVE'
        });
      }
      busDocs.push(doc);
    }
    console.log(`[Seed] ${busDocs.length} Buses verified/seeded.`);

    // 6. Routes
    const routesData = [
      {
        routeName: 'Delhi (Kashmere Gate) to Jaipur (Sindhi Camp)',
        routeCode: 'DEL-JAI-EXP',
        totalDistance: 270,
        estimatedDuration: '5h 30m',
        stops: [
          { stopId: stopMap.get('DEL-KG')._id, stopOrder: 1, distanceKm: 0, timeOffsetMinutes: 0 },
          { stopId: stopMap.get('GUR-IFF')._id, stopOrder: 2, distanceKm: 35, timeOffsetMinutes: 50 },
          { stopId: stopMap.get('BEH-MID')._id, stopOrder: 3, distanceKm: 140, timeOffsetMinutes: 180 },
          { stopId: stopMap.get('JAI-SC')._id, stopOrder: 4, distanceKm: 270, timeOffsetMinutes: 330 }
        ]
      },
      {
        routeName: 'Chandigarh (Sector 43) to Delhi (Kashmere Gate)',
        routeCode: 'CHD-DEL-EXP',
        totalDistance: 250,
        estimatedDuration: '4h 45m',
        stops: [
          { stopId: stopMap.get('CHD-43')._id, stopOrder: 1, distanceKm: 0, timeOffsetMinutes: 0 },
          { stopId: stopMap.get('AMB-CNT')._id, stopOrder: 2, distanceKm: 45, timeOffsetMinutes: 55 },
          { stopId: stopMap.get('PAN-TL')._id, stopOrder: 3, distanceKm: 165, timeOffsetMinutes: 195 },
          { stopId: stopMap.get('DEL-KG')._id, stopOrder: 4, distanceKm: 250, timeOffsetMinutes: 285 }
        ]
      },
      {
        routeName: 'Amritsar (ISBT) to Ludhiana (Central) via Jalandhar & Phagwara',
        routeCode: 'ASR-LDH-EXP',
        totalDistance: 140,
        estimatedDuration: '2h 45m',
        stops: [
          { stopId: stopMap.get('ASR-ISBT')._id, stopOrder: 1, distanceKm: 0, timeOffsetMinutes: 0 },
          { stopId: stopMap.get('JAL-CBS')._id, stopOrder: 2, distanceKm: 80, timeOffsetMinutes: 90 },
          { stopId: stopMap.get('PHG-CBS')._id, stopOrder: 3, distanceKm: 102, timeOffsetMinutes: 120 },
          { stopId: stopMap.get('LDH-CBS')._id, stopOrder: 4, distanceKm: 140, timeOffsetMinutes: 165 }
        ]
      },
      {
        routeName: 'Ludhiana (Central) to Amritsar (ISBT) via Phagwara & Jalandhar',
        routeCode: 'LDH-ASR-EXP',
        totalDistance: 140,
        estimatedDuration: '2h 45m',
        stops: [
          { stopId: stopMap.get('LDH-CBS')._id, stopOrder: 1, distanceKm: 0, timeOffsetMinutes: 0 },
          { stopId: stopMap.get('PHG-CBS')._id, stopOrder: 2, distanceKm: 38, timeOffsetMinutes: 45 },
          { stopId: stopMap.get('JAL-CBS')._id, stopOrder: 3, distanceKm: 60, timeOffsetMinutes: 75 },
          { stopId: stopMap.get('ASR-ISBT')._id, stopOrder: 4, distanceKm: 140, timeOffsetMinutes: 165 }
        ]
      },
      {
        routeName: 'Delhi (Sarai Kale Khan) to Agra (Idgah)',
        routeCode: 'DEL-AGR-EXP',
        totalDistance: 210,
        estimatedDuration: '3h 30m',
        stops: [
          { stopId: stopMap.get('DEL-SKK')._id, stopOrder: 1, distanceKm: 0, timeOffsetMinutes: 0 },
          { stopId: stopMap.get('AGR-IDG')._id, stopOrder: 2, distanceKm: 210, timeOffsetMinutes: 210 }
        ]
      },
      {
        routeName: 'Jalandhar (Central) to Phagwara (Bus Stand)',
        routeCode: 'JAL-PHG-EXP',
        totalDistance: 22,
        estimatedDuration: '0h 35m',
        stops: [
          { stopId: stopMap.get('JAL-CBS')._id, stopOrder: 1, distanceKm: 0, timeOffsetMinutes: 0 },
          { stopId: stopMap.get('PHG-CBS')._id, stopOrder: 2, distanceKm: 22, timeOffsetMinutes: 35 }
        ]
      },
      {
        routeName: 'Phagwara (Bus Stand) to Jalandhar (Central)',
        routeCode: 'PHG-JAL-EXP',
        totalDistance: 22,
        estimatedDuration: '0h 35m',
        stops: [
          { stopId: stopMap.get('PHG-CBS')._id, stopOrder: 1, distanceKm: 0, timeOffsetMinutes: 0 },
          { stopId: stopMap.get('JAL-CBS')._id, stopOrder: 2, distanceKm: 22, timeOffsetMinutes: 35 }
        ]
      }
    ];

    const routeDocs = [];
    for (const r of routesData) {
      let doc = await Route.findOne({ routeCode: r.routeCode });
      if (!doc) {
        doc = await Route.create(r);
      } else {
        doc.routeName = r.routeName;
        doc.totalDistance = r.totalDistance;
        doc.estimatedDuration = r.estimatedDuration;
        doc.stops = r.stops;
        await doc.save();
      }
      routeDocs.push(doc);
    }
    console.log(`[Seed] ${routeDocs.length} Routes verified/seeded.`);

    // 7. Trips (Recurring daily services across all corridors for the next 30 days)
    const routeMap = new Map();
    for (const r of routeDocs) {
      routeMap.set(r.routeCode, r);
    }

    const recurringServices = [
      // Delhi <-> Jaipur
      {
        routeCode: 'DEL-JAI-EXP',
        busIndex: 0,
        operatorIndex: 0,
        departureHour: 6,
        departureMin: 30,
        durationMinutes: 330,
        baseFare: 750
      },
      {
        routeCode: 'DEL-JAI-EXP',
        busIndex: 2,
        operatorIndex: 1,
        departureHour: 15,
        departureMin: 30,
        durationMinutes: 360,
        baseFare: 890
      },
      // Chandigarh -> Delhi
      {
        routeCode: 'CHD-DEL-EXP',
        busIndex: 3,
        operatorIndex: 1,
        departureHour: 7,
        departureMin: 15,
        durationMinutes: 285,
        baseFare: 550
      },
      {
        routeCode: 'CHD-DEL-EXP',
        busIndex: 0,
        operatorIndex: 0,
        departureHour: 16,
        departureMin: 45,
        durationMinutes: 285,
        baseFare: 620
      },
      // Amritsar -> Jalandhar -> Phagwara -> Ludhiana
      {
        routeCode: 'ASR-LDH-EXP',
        busIndex: 4,
        operatorIndex: 2,
        departureHour: 7,
        departureMin: 30,
        durationMinutes: 165,
        baseFare: 320
      },
      {
        routeCode: 'ASR-LDH-EXP',
        busIndex: 5,
        operatorIndex: 2,
        departureHour: 12,
        departureMin: 30,
        durationMinutes: 165,
        baseFare: 350
      },
      {
        routeCode: 'ASR-LDH-EXP',
        busIndex: 4,
        operatorIndex: 2,
        departureHour: 17,
        departureMin: 45,
        durationMinutes: 165,
        baseFare: 320
      },
      // Ludhiana -> Phagwara -> Jalandhar -> Amritsar
      {
        routeCode: 'LDH-ASR-EXP',
        busIndex: 5,
        operatorIndex: 2,
        departureHour: 8,
        departureMin: 15,
        durationMinutes: 165,
        baseFare: 350
      },
      {
        routeCode: 'LDH-ASR-EXP',
        busIndex: 4,
        operatorIndex: 2,
        departureHour: 14,
        departureMin: 0,
        durationMinutes: 165,
        baseFare: 320
      },
      {
        routeCode: 'LDH-ASR-EXP',
        busIndex: 5,
        operatorIndex: 2,
        departureHour: 19,
        departureMin: 30,
        durationMinutes: 165,
        baseFare: 350
      },
      // Delhi -> Agra
      {
        routeCode: 'DEL-AGR-EXP',
        busIndex: 1,
        operatorIndex: 0,
        departureHour: 8,
        departureMin: 0,
        durationMinutes: 210,
        baseFare: 450
      },
      {
        routeCode: 'DEL-AGR-EXP',
        busIndex: 1,
        operatorIndex: 0,
        departureHour: 15,
        departureMin: 30,
        durationMinutes: 210,
        baseFare: 480
      },
      // Dedicated Jalandhar -> Phagwara daily year-round shuttle services
      {
        routeCode: 'JAL-PHG-EXP',
        busIndex: 6,
        operatorIndex: 2,
        departureHour: 6,
        departureMin: 0,
        durationMinutes: 35,
        baseFare: 50
      },
      {
        routeCode: 'JAL-PHG-EXP',
        busIndex: 7,
        operatorIndex: 2,
        departureHour: 9,
        departureMin: 15,
        durationMinutes: 35,
        baseFare: 75
      },
      {
        routeCode: 'JAL-PHG-EXP',
        busIndex: 5,
        operatorIndex: 2,
        departureHour: 13,
        departureMin: 0,
        durationMinutes: 35,
        baseFare: 95
      },
      {
        routeCode: 'JAL-PHG-EXP',
        busIndex: 6,
        operatorIndex: 2,
        departureHour: 16,
        departureMin: 30,
        durationMinutes: 35,
        baseFare: 50
      },
      {
        routeCode: 'JAL-PHG-EXP',
        busIndex: 7,
        operatorIndex: 2,
        departureHour: 20,
        departureMin: 30,
        durationMinutes: 35,
        baseFare: 75
      },
      // Dedicated Phagwara -> Jalandhar daily year-round shuttle services
      {
        routeCode: 'PHG-JAL-EXP',
        busIndex: 6,
        operatorIndex: 2,
        departureHour: 6,
        departureMin: 45,
        durationMinutes: 35,
        baseFare: 50
      },
      {
        routeCode: 'PHG-JAL-EXP',
        busIndex: 7,
        operatorIndex: 2,
        departureHour: 10,
        departureMin: 0,
        durationMinutes: 35,
        baseFare: 75
      },
      {
        routeCode: 'PHG-JAL-EXP',
        busIndex: 5,
        operatorIndex: 2,
        departureHour: 14,
        departureMin: 30,
        durationMinutes: 35,
        baseFare: 95
      },
      {
        routeCode: 'PHG-JAL-EXP',
        busIndex: 6,
        operatorIndex: 2,
        departureHour: 17,
        departureMin: 15,
        durationMinutes: 35,
        baseFare: 50
      },
      {
        routeCode: 'PHG-JAL-EXP',
        busIndex: 7,
        operatorIndex: 2,
        departureHour: 21,
        departureMin: 15,
        durationMinutes: 35,
        baseFare: 75
      }
    ];

    // Seed recurring year-round BusService templates (run every day, all 12 months, repeat every year)
    const serviceDocs = [];
    for (const s of recurringServices) {
      const route = routeMap.get(s.routeCode);
      if (!route) continue;
      const bus = busDocs[s.busIndex] || busDocs[0];
      const operator = operatorDocs[s.operatorIndex] || operatorDocs[0];

      const hh = String(s.departureHour).padStart(2, '0');
      const mm = String(s.departureMin).padStart(2, '0');
      const departureTimeIST = `${hh}:${mm}`;
      const serviceCode = `${s.routeCode}-${hh}${mm}`;

      let tripState = 'Interstate';
      if (
        s.routeCode.includes('ASR') ||
        s.routeCode.includes('LDH') ||
        s.routeCode.includes('JAL') ||
        s.routeCode.includes('PHG')
      ) tripState = 'Punjab';
      else if (s.routeCode === 'DEL-JAI-EXP') tripState = 'Delhi';
      else if (s.routeCode === 'CHD-DEL-EXP') tripState = 'Punjab';
      else if (s.routeCode === 'DEL-AGR-EXP') tripState = 'Uttar Pradesh';

      const svc = await BusService.findOneAndUpdate(
        { serviceCode },
        {
          $set: {
            routeId: route._id,
            busId: bus._id,
            operatorId: operator._id,
            departureTimeIST,
            durationMinutes: s.durationMinutes,
            baseFare: s.baseFare,
            state: tripState,
            daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
            validMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
            repeatsYearly: true,
            status: 'ACTIVE'
          }
        },
        { upsert: true, new: true }
      );
      serviceDocs.push({ svc, bus });
    }
    console.log(`[Seed] ${serviceDocs.length} Year-Round Recurring BusServices seeded (repeats every year).`);

    // Pre-materialize the next 30 days of Trips; any other date in any year auto-materializes on search!
    const tripDocs = [];
    const todayIST = getTodayIST();
    for (let dayOffset = 0; dayOffset <= 30; dayOffset++) {
      const istDateStr = addDaysToDateString(todayIST, dayOffset);
      for (const { svc, bus } of serviceDocs) {
        const svcWithBus = svc.toObject();
        svcWithBus.busId = bus;
        const { trip } = await materializeTripForServiceDate(svcWithBus, istDateStr);
        tripDocs.push(trip);
      }
    }
    console.log(`[Seed] ${tripDocs.length} Upcoming Trips pre-materialized across 30 days (all other dates auto-generate on demand).`);

    // 8. Demo Booking (Seed one confirmed booking on Trip 0 for Vikram Sharma)
    const demoTrip = tripDocs[0];
    const customerUser = userDocs.find((u) => u.role === USER_ROLES.CUSTOMER) || userDocs[userDocs.length - 1];
    const existingDemoBooking = await Booking.findOne({
      $or: [{ pnr: 'YS7A9K2M' }, { userId: customerUser._id, tripId: demoTrip._id }]
    });

    if (!existingDemoBooking) {
      const demoSeats = ['1A', '1B'];
      const demoBooking = await Booking.create({
        pnr: 'YS7A9K2M',
        userId: customerUser._id,
        tripId: demoTrip._id,
        boardingStopId: stopMap.get('DEL-KG')._id,
        droppingStopId: stopMap.get('JAI-SC')._id,
        passengers: [
          {
            name: 'Vikram Sharma',
            age: 32,
            gender: 'MALE',
            seatNumber: '1A',
            phone: '+91-9876543213',
            email: 'customer@myjourney.in'
          },
          {
            name: 'Ananya Sharma',
            age: 29,
            gender: 'FEMALE',
            seatNumber: '1B',
            phone: '+91-9876543213',
            email: 'ananya@example.com'
          }
        ],
        seatNumbers: demoSeats,
        fareBreakdown: {
          perPassengerFare: 750,
          baseFareTotal: 1500,
          gstAmount: 75,
          serviceFee: 20
        },
        totalAmount: 1595,
        status: BOOKING_STATUS.CONFIRMED,
        paymentStatus: PAYMENT_STATUS.SIMULATED_SUCCESS,
        bookingDate: new Date()
      });

      // Mark seats 1A and 1B as BOOKED in SeatInventory
      await SeatInventory.updateMany(
        {
          tripId: demoTrip._id,
          seatNumber: { $in: demoSeats }
        },
        {
          $set: {
            status: SEAT_STATUS.BOOKED,
            bookingId: demoBooking._id
          }
        }
      );

      // Also persist in myjourneycollection
      await MyJourney.findOneAndUpdate(
        { pnr: demoBooking.pnr },
        {
          type: 'BOOKING',
          pnr: demoBooking.pnr,
          bookingId: demoBooking._id,
          tripId: demoTrip._id,
          routeName: 'Delhi (Kashmere Gate) to Jaipur (Sindhi Camp)',
          originCity: 'Delhi',
          destinationCity: 'Jaipur',
          boardingStop: 'Kashmere Gate ISBT',
          droppingStop: 'Sindhi Camp Central Bus Stand',
          departureAt: demoTrip.departureAt,
          arrivalAt: demoTrip.arrivalAt,
          busType: 'Volvo Multi-Axle AC (2+2)',
          busRegistration: 'DL-01-AB-1024',
          operatorName: 'Delhi State Road Transport Corporation (DSRTC)',
          passengers: demoBooking.passengers,
          seatNumbers: demoSeats,
          totalAmount: 1595,
          fareBreakdown: demoBooking.fareBreakdown,
          status: BOOKING_STATUS.CONFIRMED,
          paymentStatus: PAYMENT_STATUS.SIMULATED_SUCCESS,
          bookingDate: new Date()
        },
        { upsert: true, new: true }
      );

      console.log(`[Seed] Demo booking created with PNR ${demoBooking.pnr} for ${customerUser.name}.`);
    }

    // 9. Sync available journeys to myjourneycollection
    for (const trip of tripDocs) {
      await MyJourney.findOneAndUpdate(
        { tripId: trip._id, type: 'TRIP_SCHEDULE' },
        {
          type: 'TRIP_SCHEDULE',
          tripId: trip._id,
          routeName: trip.routeId?.routeName || 'Intercity Journey Corridor',
          departureAt: trip.departureAt,
          arrivalAt: trip.arrivalAt,
          baseFare: trip.baseFare,
          totalAmount: trip.baseFare,
          status: trip.status,
          journeyDetails: {
            busId: trip.busId,
            operatorId: trip.operatorId,
            routeId: trip.routeId
          }
        },
        { upsert: true, new: true }
      );
    }
    console.log(`[Seed] myjourneycollection synchronized with journey records.`);

    console.log('\n========================================');
    console.log('✅ MYJOURNEY DATABASE SEED COMPLETE');
    console.log('========================================');
    console.log('Demo Credentials:');
    console.log('• Super Admin: nwdpramod12305901@gmail.com / @123Prazapati');
    console.log('• Operator: operator.delhi@myjourney.in / ' + SEED_PASSWORD);
    console.log('• Operator: operator.jaipur@myjourney.in / ' + SEED_PASSWORD);
    console.log('• Customer: customer@myjourney.in / ' + SEED_PASSWORD);
    console.log('========================================\n');

    return { success: true };
  } catch (err) {
    console.error('[Seed Error] Failed to seed database:', err);
    throw err;
  }
};

// Execute if run directly from CLI
if (process.argv[1]?.includes('seed.js')) {
  runSeed()
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
}

