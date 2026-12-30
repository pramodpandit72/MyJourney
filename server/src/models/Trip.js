import mongoose from 'mongoose';
import { TRIP_STATUS } from '../config/constants.js';

const tripSchema = new mongoose.Schema(
  {
    routeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Route',
      required: [true, 'Route is required'],
      index: true
    },
    busId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Bus',
      required: [true, 'Bus is required'],
      index: true
    },
    operatorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Operator',
      required: [true, 'Operator is required'],
      index: true
    },
    departureAt: {
      type: Date,
      required: [true, 'Departure date and time is required'],
      index: true
    },
    arrivalAt: {
      type: Date,
      required: [true, 'Arrival date and time is required']
    },
    baseFare: {
      type: Number,
      required: [true, 'Base fare is required'],
      min: [1, 'Base fare must be positive']
    },
    currency: {
      type: String,
      default: 'INR'
    },
    state: {
      type: String,
      trim: true,
      default: ''
    },
    status: {
      type: String,
      enum: Object.values(TRIP_STATUS),
      default: TRIP_STATUS.SCHEDULED,
      index: true
    },
    // Optional link to a recurring year-round BusService template
    serviceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'BusService',
      default: null,
      index: true
    },
    // Calendar date in Asia/Kolkata (YYYY-MM-DD) for recurring service instances
    serviceDateIST: {
      type: String,
      default: null,
      trim: true
    }
  },
  {
    timestamps: true
  }
);

// Compound index to help query trips by route and departure
tripSchema.index({ routeId: 1, departureAt: 1, status: 1 });

// Prevent duplicate trip instances for the same recurring service on the same IST date
tripSchema.index(
  { serviceId: 1, serviceDateIST: 1 },
  {
    unique: true,
    partialFilterExpression: {
      serviceId: { $type: 'objectId' },
      serviceDateIST: { $type: 'string' }
    }
  }
);

export default mongoose.model('Trip', tripSchema);

