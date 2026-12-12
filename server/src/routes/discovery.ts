import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { authenticateOptional, authenticateToken } from '../middleware/auth.js';
import {
  analyzePatientRequirement,
  findNextAvailableSlots,
  getDoctorAvailableSlotsForDate,
  getGeocodingHealthStatus,
  getGoogleMapsApiKey,
  reverseGeocodeCoordinates,
  runSmartClinicDiscovery,
  submitDiscoveryBooking,
  suggestLocations,
  validateLocationConsentAndCoords,
} from '../services/discovery/index.js';

const router = Router();

const searchSchema = z.object({
  symptoms: z.string().max(1000).optional(),
  specialty: z.string().max(120).optional(),
  locationSource: z.enum(['geolocation', 'manual']),
  consentGranted: z.boolean().optional(),
  lat: z.number().optional(),
  lng: z.number().optional(),
  manualQuery: z.string().max(250).optional(),
  travelMode: z.enum(['driving', 'walking', 'two_wheeler']).optional(),
  radiusMeters: z.number().min(1000).max(50000).optional(),
});

const bookSchema = z.object({
  clinicId: z.string().min(1),
  clinicName: z.string().min(1),
  clinicAddress: z.string().min(1),
  doctorId: z.string().optional(),
  bookingMode: z.enum(['medimate_live', 'external_contact']),
  date: z.string().min(8),
  timeSlot: z.string().min(4),
  consultationType: z.enum(['in_person', 'online']).default('in_person'),
  symptoms: z.string().max(1000).optional(),
  consentToShareDetails: z.boolean(),
  phone: z.string().nullable().optional(),
  bookingUrl: z.string().nullable().optional(),
  directionsUrl: z.string().optional(),
});

// Provider & integration status (never exposes API keys)
router.get('/config', (_req: Request, res: Response): void => {
  const hasGoogle = Boolean(getGoogleMapsApiKey());
  const geocodeHealth = getGeocodingHealthStatus();
  res.json({
    success: true,
    data: {
      defaultMapProvider: 'openstreetmap_leaflet',
      placesProvider: hasGoogle ? 'google_places' : 'openstreetmap',
      routingProvider: hasGoogle ? 'google_routes' : 'osrm',
      geocodingProvider: geocodeHealth.googleGeocodingHealthy ? 'google_geocoding' : 'openstreetmap_nominatim',
      autocompleteProvider: geocodeHealth.autocompleteProvider,
      supportsTwoWheelerExact: hasGoogle,
      googleMapsConfigured: hasGoogle,
      medimateLiveBookingEnabled: true,
    },
  });
});

// Autocomplete location suggestions for manual area / city / PIN code entry
router.get('/locations/suggest', async (req: Request, res: Response): Promise<void> => {
  try {
    const q = String(req.query.q || '').trim();
    if (q.length < 2) {
      res.json({ success: true, data: [] });
      return;
    }
    const suggestions = await suggestLocations(q);
    res.json({ success: true, data: suggestions });
  } catch {
    res.status(502).json({ success: false, error: 'Location search service is temporarily unavailable.' });
  }
});

// Reverse geocode consented GPS coordinates
router.post('/locations/reverse', async (req: Request, res: Response): Promise<void> => {
  try {
    const { lat, lng, consentGranted } = req.body || {};
    const check = validateLocationConsentAndCoords({
      source: 'geolocation',
      consentGranted,
      lat,
      lng,
    });
    if (!check.valid) {
      res.status(400).json({ success: false, error: check.error });
      return;
    }
    const label = await reverseGeocodeCoordinates(lat, lng);
    res.json({ success: true, data: { label, lat, lng } });
  } catch {
    res.status(502).json({ success: false, error: 'Failed to resolve coordinates.' });
  }
});

// Analyze patient requirements & screen emergencies
router.post('/analyze', authenticateOptional, (req: Request, res: Response): void => {
  try {
    const { message, state } = req.body || {};
    if (!message || typeof message !== 'string') {
      res.status(400).json({ success: false, error: 'Message is required.' });
      return;
    }
    const out = analyzePatientRequirement(message, state);
    res.json({ success: true, data: out });
  } catch {
    res.status(500).json({ success: false, error: 'Failed to analyze requirement.' });
  }
});

// Search nearby clinics, calculate road routes, evaluate live status & generate 3 recommendations
router.post('/search', authenticateOptional, async (req: Request, res: Response): Promise<void> => {
  try {
    const parsed = searchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: 'Invalid location or search parameters.' });
      return;
    }

    const outcome = await runSmartClinicDiscovery(parsed.data);
    if (!outcome.ok) {
      if (outcome.emergency?.isEmergency) {
        res.status(200).json({
          success: true,
          data: { emergency: outcome.emergency },
        });
        return;
      }
      const status = outcome.errorCode === 'LOCATION_NOT_FOUND' ? 404 : 400;
      res.status(status).json({
        success: false,
        error: outcome.error,
        errorCode: outcome.errorCode,
      });
      return;
    }

    res.json({ success: true, data: outcome.result });
  } catch (err: any) {
    console.error('[Discovery Search Error]:', err);
    res.status(500).json({ success: false, error: 'Clinic discovery encountered an unexpected error.' });
  }
});

// Live appointment slots for a verified MediMate doctor/clinic
router.get('/slots/:doctorId/:date', authenticateOptional, (req: Request, res: Response): void => {
  try {
    const { doctorId, date } = req.params;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      res.status(400).json({ success: false, error: 'Date must be in YYYY-MM-DD format.' });
      return;
    }
    const autoNext = req.query.autoNext === '1' || req.query.autoNext === 'true';
    const result = getDoctorAvailableSlotsForDate(doctorId, date);
    const hasOpen = result.doctorHasSchedule && result.slots.some(s => s.available);
    if (autoNext && !hasOpen) {
      const next = findNextAvailableSlots(doctorId, date, new Date(), 7);
      if (next) {
        res.json({
          success: true,
          data: {
            slots: next.slots,
            doctorHasSchedule: true,
            resolvedDate: next.date,
            shiftedFromRequestedDate: next.date !== date,
          },
        });
        return;
      }
    }
    res.json({
      success: true,
      data: {
        ...result,
        resolvedDate: date,
        shiftedFromRequestedDate: false,
      },
    });
  } catch {
    res.status(500).json({ success: false, error: 'Failed to fetch slots.' });
  }
});

// Confirm and submit an appointment booking (requires auth + explicit consent)
router.post('/book', authenticateToken, async (req: Request, res: Response): Promise<void> => {
  try {
    const parsed = bookSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: 'Invalid appointment booking details.' });
      return;
    }

    const result = await submitDiscoveryBooking({
      ...parsed.data,
      patientUserId: req.user!.userId,
    });

    if (!result.booked && result.status === 'failed') {
      const status =
        result.errorCode === 'DUPLICATE_BOOKING' || result.errorCode === 'SLOT_UNAVAILABLE'
          ? 409
          : result.errorCode === 'PROVIDER_UNREACHABLE' || result.errorCode === 'PROVIDER_BOOKING_FAILED'
          ? 502
          : 400;
      res.status(status).json({ success: false, error: result.message, data: result });
      return;
    }

    res.status(result.booked ? 201 : 200).json({ success: true, data: result });
  } catch (err: any) {
    console.error('[Discovery Book Error]:', err);
    res.status(500).json({ success: false, error: 'Appointment booking failed.' });
  }
});

// Server-side proxy for Google Place photos (never exposes GOOGLE_MAPS_API_KEY to browser)
router.get('/place-photo', async (req: Request, res: Response): Promise<void> => {
  const apiKey = getGoogleMapsApiKey();
  const photoName = String(req.query.name || '').trim();
  if (!apiKey || !photoName || !photoName.startsWith('places/')) {
    res.status(404).end();
    return;
  }

  try {
    const url = `https://places.googleapis.com/v1/${photoName}/media?maxWidthPx=600&key=${apiKey}`;
    const photoRes = await fetch(url);
    if (!photoRes.ok) {
      res.status(404).end();
      return;
    }
    const contentType = photoRes.headers.get('content-type') || 'image/jpeg';
    const buf = Buffer.from(await photoRes.arrayBuffer());
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(buf);
  } catch {
    res.status(404).end();
  }
});

export default router;
