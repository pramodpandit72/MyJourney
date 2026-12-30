import { z } from 'zod';

export const operatorSchema = z.object({
  name: z.string().trim().min(2, 'Operator name must be at least 2 characters'),
  operatorCode: z.string().trim().min(2).toUpperCase(),
  contactEmail: z.string().trim().email(),
  phone: z.string().trim().min(7),
  address: z.string().trim().optional().default(''),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional().default('ACTIVE')
});

export const busSchema = z.object({
  operatorId: z.string().min(1, 'Operator is required'),
  registrationNumber: z.string().trim().min(4).toUpperCase(),
  busType: z.string().min(2),
  totalSeats: z.coerce.number().int().min(10).max(60),
  amenities: z.array(z.string()).optional().default([]),
  status: z.enum(['ACTIVE', 'MAINTENANCE', 'INACTIVE']).optional().default('ACTIVE')
});

export const stopSchema = z.object({
  name: z.string().trim().min(2, 'Stop name is required'),
  city: z.string().trim().min(2, 'City is required'),
  state: z.string().trim().min(2, 'State is required'),
  stopCode: z.string().trim().min(2).toUpperCase(),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional().default('ACTIVE')
});

export const routeSchema = z.object({
  routeName: z.string().trim().min(2, 'Route name is required'),
  routeCode: z.string().trim().min(2).toUpperCase(),
  stops: z.array(z.object({
    stopId: z.string().min(1, 'Stop ID is required'),
    stopOrder: z.number().int().min(0),
    distanceKm: z.number().min(0),
    timeOffsetMinutes: z.number().min(0).optional().default(0)
  })).min(2, 'Route must have at least 2 stops'),
  totalDistance: z.coerce.number().min(1, 'Total distance must be at least 1 km'),
  estimatedDuration: z.string().min(1, 'Estimated duration is required'),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional().default('ACTIVE')
});

export const tripSchema = z.object({
  routeId: z.string().min(1, 'Route is required'),
  busId: z.string().min(1, 'Bus is required'),
  operatorId: z.string().min(1, 'Operator is required'),
  departureAt: z.string().datetime().or(z.date()),
  arrivalAt: z.string().datetime().or(z.date()),
  baseFare: z.coerce.number().min(1, 'Base fare must be positive'),
  state: z.string().trim().optional(),
  currency: z.string().optional().default('INR'),
  status: z.enum(['SCHEDULED', 'ON_ROUTE', 'COMPLETED', 'CANCELLED', 'DELAYED']).optional().default('SCHEDULED')
});

export const updateTripSchema = z.object({
  routeId: z.string().optional(),
  busId: z.string().optional(),
  operatorId: z.string().optional(),
  departureAt: z.string().datetime().or(z.date()).optional(),
  arrivalAt: z.string().datetime().or(z.date()).optional(),
  baseFare: z.coerce.number().min(1).optional(),
  state: z.string().trim().optional(),
  status: z.enum(['SCHEDULED', 'ON_ROUTE', 'COMPLETED', 'CANCELLED', 'DELAYED']).optional()
});

export const createStateAdminSchema = z.object({
  name: z.string().trim().min(2, 'Name is required'),
  email: z.string().trim().email('Invalid email address').toLowerCase(),
  password: z.string().min(6, 'Password must be at least 6 characters long'),
  phone: z.string().trim().optional().default(''),
  assignedState: z.string().trim().min(2, 'Assigned state is required'),
  verificationStatus: z.enum(['PENDING', 'VERIFIED', 'REJECTED']).optional().default('VERIFIED')
});

export const cancellationPolicySchema = z.object({
  policyName: z.string().trim().min(2),
  refundTiers: z.array(z.object({
    minHoursBeforeDeparture: z.coerce.number().min(0),
    refundPercentage: z.coerce.number().min(0).max(100)
  })).min(1, 'At least one refund tier is required'),
  active: z.boolean().optional().default(true)
});

export const busServiceSchema = z.object({
  serviceCode: z.string().trim().min(2, 'Service code is required').toUpperCase(),
  routeId: z.string().min(1, 'Route is required'),
  busId: z.string().min(1, 'Bus is required'),
  operatorId: z.string().min(1, 'Operator is required'),
  departureTimeIST: z
    .string()
    .trim()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Departure time must be in HH:mm 24-hour IST format'),
  durationMinutes: z.coerce.number().int().min(15).max(4320),
  baseFare: z.coerce.number().min(1, 'Base fare must be positive'),
  state: z.string().trim().optional(),
  currency: z.string().optional().default('INR'),
  daysOfWeek: z
    .array(z.coerce.number().int().min(0).max(6))
    .min(1, 'Select at least one day of the week')
    .optional()
    .default([0, 1, 2, 3, 4, 5, 6]),
  validMonths: z
    .array(z.coerce.number().int().min(1).max(12))
    .min(1, 'Select at least one month')
    .optional()
    .default([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]),
  repeatsYearly: z.boolean().optional().default(true),
  status: z.enum(['ACTIVE', 'PAUSED']).optional().default('ACTIVE')
});

export const updateBusServiceSchema = busServiceSchema.partial();

