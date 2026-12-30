import mongoose from 'mongoose';

const busServiceSchema = new mongoose.Schema(
  {
    serviceCode: {
      type: String,
      required: [true, 'Service code is required'],
      unique: true,
      trim: true,
      uppercase: true
    },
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
    // Departure time in Asia/Kolkata (IST), 24-hour "HH:mm" format (e.g. "06:30", "15:30")
    departureTimeIST: {
      type: String,
      required: [true, 'Departure time (IST) is required'],
      match: [/^([01]\d|2[0-3]):[0-5]\d$/, 'Departure time must be in HH:mm 24-hour format']
    },
    durationMinutes: {
      type: Number,
      required: [true, 'Duration in minutes is required'],
      min: [15, 'Duration must be at least 15 minutes'],
      max: [4320, 'Duration cannot exceed 72 hours']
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
      default: '',
      index: true
    },
    // 0 = Sunday, 1 = Monday, ... 6 = Saturday. All 7 = daily service every day of the year.
    daysOfWeek: {
      type: [Number],
      default: [0, 1, 2, 3, 4, 5, 6],
      validate: {
        validator: (arr) =>
          Array.isArray(arr) &&
          arr.length >= 1 &&
          arr.every((d) => Number.isInteger(d) && d >= 0 && d <= 6),
        message: 'daysOfWeek must contain integers between 0 (Sun) and 6 (Sat)'
      }
    },
    // 1 = January ... 12 = December. All 12 = full year, repeating annually.
    validMonths: {
      type: [Number],
      default: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
      validate: {
        validator: (arr) =>
          Array.isArray(arr) &&
          arr.length >= 1 &&
          arr.every((m) => Number.isInteger(m) && m >= 1 && m <= 12),
        message: 'validMonths must contain integers between 1 (Jan) and 12 (Dec)'
      }
    },
    // When true, schedule repeats automatically every calendar year with no expiration
    repeatsYearly: {
      type: Boolean,
      default: true
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'PAUSED'],
      default: 'ACTIVE',
      index: true
    }
  },
  {
    timestamps: true
  }
);

busServiceSchema.index({ status: 1, routeId: 1 });

export default mongoose.model('BusService', busServiceSchema);
