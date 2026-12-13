import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { EventEmitter } from 'events';
import { PassThrough } from 'stream';
import http from 'http';

process.env.DATABASE_PATH = ':memory:';

import { app, seedInitialData } from './index.js';
import { initializeDatabase, closeDatabase } from './db/index.js';
import { queryOne, execute } from './db/helpers.js';
import {
  analyzePatientRequirement,
  hasDiscoveryBookingIntent,
  checkEmergencySymptoms,
  classifyMedicalSpecialty,
  validateLocationConsentAndCoords,
  runSmartClinicDiscovery,
  submitDiscoveryBooking,
  evaluateOpeningHoursString,
  evaluateClinicAvailability,
  type GeocodeProvider,
  type ExternalClinicDirectoryProvider,
  type RoutingProvider,
  type RawClinicCandidate,
} from './services/discovery/index.js';

interface TestResponse {
  status: number;
  body: any;
  text: string;
}

function invokeApp(
  method: string,
  url: string,
  options: { body?: any; headers?: Record<string, string> } = {}
): Promise<TestResponse> {
  return new Promise((resolve, reject) => {
    const socket = new PassThrough() as any;
    socket.remoteAddress = '127.0.0.1';
    socket.destroy = () => {};

    const req = new http.IncomingMessage(socket);
    req.method = method;
    req.url = url;

    const headers: Record<string, string> = {};
    for (const [k, v] of Object.entries(options.headers || {})) {
      headers[k.toLowerCase()] = v;
    }

    let rawBody: Buffer | null = null;
    if (options.body !== undefined) {
      const jsonStr = typeof options.body === 'string' ? options.body : JSON.stringify(options.body);
      rawBody = Buffer.from(jsonStr, 'utf8');
      headers['content-type'] = headers['content-type'] || 'application/json';
      headers['content-length'] = String(rawBody.byteLength);
    }
    req.headers = headers;

    const res = new http.ServerResponse(req);
    const chunks: Buffer[] = [];
    const origWrite = res.write.bind(res);
    const origEnd = res.end.bind(res);

    (res as any).write = (chunk: any, ...args: any[]) => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      return origWrite(chunk, ...args);
    };

    (res as any).end = (chunk?: any, ...args: any[]) => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      const result = origEnd(chunk, ...args);
      const text = Buffer.concat(chunks).toString('utf8');
      let parsed: any = null;
      try {
        parsed = text ? JSON.parse(text) : null;
      } catch {
        parsed = text;
      }
      resolve({ status: res.statusCode, body: parsed, text });
      return result;
    };

    (app as unknown as EventEmitter);
    app(req as any, res as any, (err: any) => {
      if (err) reject(err);
    });

    process.nextTick(() => {
      if (rawBody) {
        req.push(rawBody);
      }
      req.push(null);
    });
  });
}

// Deterministic test double providers (avoids external network inside sandbox)
const mockGeocodeProvider: GeocodeProvider = {
  async suggest(query: string) {
    if (query.includes('560038') || query.toLowerCase().includes('indiranagar')) {
      return [
        {
          label: 'Indiranagar, Bengaluru, Karnataka, 560038',
          lat: 12.9784,
          lng: 77.6408,
          city: 'Bengaluru',
          pincode: '560038',
          country: 'India',
        },
      ];
    }
    return [];
  },
  async geocode(query: string) {
    if (query.includes('560038') || query.toLowerCase().includes('indiranagar')) {
      return {
        label: 'Indiranagar, Bengaluru, Karnataka, 560038',
        lat: 12.9784,
        lng: 77.6408,
        source: 'manual',
        consentGranted: true,
        area: 'Indiranagar',
        city: 'Bengaluru',
        pincode: '560038',
      };
    }
    return null;
  },
  async reverse(lat: number, lng: number) {
    return `Indiranagar, Bengaluru (${lat.toFixed(4)}, ${lng.toFixed(4)})`;
  },
};

function makeRoutingProvider(distancesKmMap: Record<string, { km: number; mins: number }>): RoutingProvider {
  return {
    async computeRoute(_origin, destination, travelMode) {
      const key = `${destination.lat.toFixed(4)},${destination.lng.toFixed(4)}`;
      const entry = distancesKmMap[key] || { km: 3.5, mins: 12 };
      const factor = travelMode === 'walking' ? 3.2 : travelMode === 'two_wheeler' ? 0.85 : 1;
      return {
        distanceMeters: Math.round(entry.km * 1000),
        durationSeconds: Math.round(entry.mins * 60 * factor),
        summary: `Road route via City Main Road (${travelMode})`,
      };
    },
  };
}

function makeExternalDirectory(clinics: RawClinicCandidate[]): ExternalClinicDirectoryProvider {
  return {
    async searchNearby() {
      return clinics;
    },
  };
}

describe('Sakhi Smart Healthcare Discovery & Appointment Booking Scenarios (1-12)', () => {
  let patientToken = '';
  let seededDoctorId = '';

  beforeAll(async () => {
    await initializeDatabase();
    await seedInitialData();

    const loginRes = await invokeApp('POST', '/api/auth/login', {
      body: { email: 'patient@medimate.ai', password: 'Patient@123', role: 'patient' },
    });
    expect(loginRes.status).toBe(200);
    patientToken = loginRes.body.data.accessToken;

    const doc = queryOne(`SELECT user_id FROM doctor_profiles WHERE specialization = 'General Physician' LIMIT 1`);
    expect(doc).toBeDefined();
    seededDoctorId = doc.user_id;
  });

  afterAll(() => {
    closeDatabase();
  });

  it('Scenario 1: Patient requests a dermatologist -> conversational requirement flow & specialty mapping', async () => {
    // First turn: generic booking intent triggers conversational requirement questions
    const step1 = analyzePatientRequirement('I want to book an appointment');
    expect(step1.nextStep).toBe('ask_followup');
    expect(step1.state.stage).toBe('analyzing_symptoms');
    expect(step1.replyMessage.toLowerCase()).toContain('health problem or symptoms');

    // Second turn: patient describes skin irritation for 3 days
    const step2 = analyzePatientRequirement('I have skin rash and itching for 3 days', step1.state);
    expect(step2.nextStep).toBe('request_location');
    expect(step2.state.stage).toBe('awaiting_location');
    expect(step2.state.identifiedSpecialty).toBe('Dermatologist');
    expect(step2.replyMessage.toLowerCase()).toContain('location');

    // Verify Sakhi HTTP /api/sakhi/chat handles booking flow cleanly
    const chatRes = await invokeApp('POST', '/api/sakhi/chat', {
      headers: { Authorization: `Bearer ${patientToken}` },
      body: {
        message: 'I have acne and skin irritation for 5 days and want to book a dermatologist',
        context: {
          discoveryState: { stage: 'idle' },
        },
      },
    });

    expect(chatRes.status).toBe(200);
    expect(chatRes.body.success).toBe(true);
    expect(chatRes.body.data.actions.some((a: any) => a.type === 'request_location_choice')).toBe(true);
    expect(chatRes.body.data.discoveryState.identifiedSpecialty).toBe('Dermatologist');
  });

  it('recognizes English, transliterated Kannada, and Kannada-script appointment requests', () => {
    const cases = [
      {
        message: 'I need an appointment with a dermatologist near me.',
        language: 'en' as const,
        specialty: 'Dermatologist',
      },
      {
        message: 'Nange hatra iro hospital alli skin doctor appointment beku.',
        language: 'kn' as const,
        specialty: 'Dermatologist',
      },
      {
        message: 'Nange neurologist appointment beku.',
        language: 'kn' as const,
        specialty: 'Neurologist',
      },
      {
        message: 'ನನಗೆ ಹತ್ತಿರದ ಆಸ್ಪತ್ರೆಯಲ್ಲಿ ಹೃದ್ರೋಗ ತಜ್ಞರನ್ನು ಭೇಟಿ ಮಾಡಬೇಕು.',
        language: 'kn' as const,
        specialty: 'Cardiologist',
      },
    ];

    for (const testCase of cases) {
      expect(hasDiscoveryBookingIntent(testCase.message)).toBe(true);
      const analysis = analyzePatientRequirement(testCase.message, undefined, testCase.language);
      expect(analysis.nextStep).toBe('request_location');
      expect(analysis.state.identifiedSpecialty).toBe(testCase.specialty);
      expect(analysis.replyMessage).toMatch(testCase.language === 'kn' ? /ಸ್ಥಳ|ಸ್ಥಳವನ್ನು/ : /location/i);
    }

    const neurologist = analyzePatientRequirement('I need an appointment with a neurologist', undefined, 'en');
    expect(neurologist.state.identifiedSpecialty).toBe('Neurologist');
    expect(neurologist.nextStep).toBe('request_location');

    const surgeon = analyzePatientRequirement('I need a general surgeon appointment', undefined, 'en');
    expect(surgeon.state.identifiedSpecialty).toBe('General Surgeon');
    expect(surgeon.nextStep).toBe('request_location');

    const unclearSurgery = analyzePatientRequirement('I need surgery', undefined, 'en');
    expect(unclearSurgery.nextStep).toBe('ask_followup');
    expect(unclearSurgery.replyMessage).toMatch(/General Physician|surgeon/i);
  });

  it('Scenario 2: Patient describes fever -> classifies as General Physician & discovers matching clinics', async () => {
    const specialtyMatch = classifyMedicalSpecialty('High fever and body weakness since yesterday');
    expect(specialtyMatch.specialty).toBe('General Physician');

    const analysis = analyzePatientRequirement('I have fever and cold for 2 days');
    expect(analysis.state.identifiedSpecialty).toBe('General Physician');
    expect(analysis.nextStep).toBe('request_location');

    const search = await runSmartClinicDiscovery({
      symptoms: 'fever and weakness for 2 days',
      locationSource: 'manual',
      manualQuery: '560038',
      includeInternalDb: true,
      geocodeProviderOverride: mockGeocodeProvider,
      externalDirectoryOverride: makeExternalDirectory([]),
      routingProviderOverride: makeRoutingProvider({
        '12.9784,77.6408': { km: 1.4, mins: 6 },
      }),
      now: new Date(2026, 11, 4, 11, 0, 0), // Friday 11:00 AM
    });

    expect(search.ok).toBe(true);
    expect(search.result?.specialty).toBe('General Physician');
    expect(search.result?.clinics.length).toBeGreaterThanOrEqual(1);
    expect(search.result?.recommendations.bestOverall.clinic).not.toBeNull();
  });

  it('Scenario 3: Patient denies geolocation permission and falls back to manual PIN code 560038', async () => {
    // 1) Geolocation without explicit consent must be rejected
    const deniedCheck = validateLocationConsentAndCoords({
      source: 'geolocation',
      consentGranted: false,
      lat: 12.9784,
      lng: 77.6408,
    });
    expect(deniedCheck.valid).toBe(false);

    const apiDeniedRes = await invokeApp('POST', '/api/discovery/search', {
      body: {
        specialty: 'General Physician',
        locationSource: 'geolocation',
        consentGranted: false,
        lat: 12.9784,
        lng: 77.6408,
      },
    });
    expect(apiDeniedRes.status).toBe(400);
    expect(apiDeniedRes.body.success).toBe(false);

    // 2) Patient falls back to manual PIN code 560038
    const manualSearch = await runSmartClinicDiscovery({
      specialty: 'General Physician',
      locationSource: 'manual',
      manualQuery: '560038',
      includeInternalDb: true,
      geocodeProviderOverride: mockGeocodeProvider,
      externalDirectoryOverride: makeExternalDirectory([]),
      routingProviderOverride: makeRoutingProvider({
        '12.9308,77.5838': { km: 0.9, mins: 4 },
        '12.9784,77.6408': { km: 0.9, mins: 4 },
      }),
      now: new Date(2026, 11, 4, 11, 0, 0),
    });

    expect(manualSearch.ok).toBe(true);
    expect(manualSearch.result?.location.source).toBe('manual');
    expect(manualSearch.result?.location.pincode).toBe('560038');
    expect(manualSearch.result?.clinics[0].distanceKm).toBe(0.9);
  });

  it('Scenario 4: Patient shares current GPS location with explicit consent -> reverse geocoded & discovers clinics', async () => {
    const outcome = await runSmartClinicDiscovery({
      symptoms: 'tooth pain for 2 days',
      locationSource: 'geolocation',
      consentGranted: true,
      lat: 12.9784,
      lng: 77.6408,
      travelMode: 'two_wheeler',
      includeInternalDb: false,
      geocodeProviderOverride: mockGeocodeProvider,
      externalDirectoryOverride: makeExternalDirectory([
        {
          id: 'osm-dental-1',
          name: 'Indiranagar Dental Care',
          facilityType: 'clinic',
          doctorName: 'Dr. Kavita Menon',
          doctorCredentialsVerified: true,
          specialization: 'Dentist',
          matchedSpecialties: ['Dentist'],
          address: '100 Feet Road, Indiranagar, Bengaluru 560038',
          lat: 12.9799,
          lng: 77.6412,
          phone: '+91 80 4123 9988',
          websiteUrl: 'https://indiranagardental.example.com',
          bookingUrl: null,
          imageUrl: null,
          operatingHoursText: 'Mo-Sa 09:30-20:00',
          providerOpenNow: true,
          consultationFee: 400,
          bookingMode: 'external_contact',
          providerSource: 'openstreetmap',
          providerVerified: true,
        },
      ]),
      routingProviderOverride: makeRoutingProvider({
        '12.9799,77.6412': { km: 1.2, mins: 5 },
      }),
      now: new Date(2026, 11, 4, 11, 0, 0),
    });

    expect(outcome.ok).toBe(true);
    expect(outcome.result?.specialty).toBe('Dentist');
    expect(outcome.result?.location.source).toBe('geolocation');
    expect(outcome.result?.location.label).toContain('Indiranagar');
    expect(outcome.result?.clinics[0].travelMode).toBe('two_wheeler');
    expect(outcome.result?.clinics[0].distanceKm).toBe(1.2);
  });

  it('Scenario 5: No suitable clinic found nearby -> returns empty list with clear explanation', async () => {
    const outcome = await runSmartClinicDiscovery({
      specialty: 'Ophthalmologist',
      locationSource: 'manual',
      manualQuery: '560038',
      includeInternalDb: false,
      geocodeProviderOverride: mockGeocodeProvider,
      externalDirectoryOverride: makeExternalDirectory([]),
      routingProviderOverride: makeRoutingProvider({}),
    });

    expect(outcome.ok).toBe(true);
    expect(outcome.result?.clinics).toHaveLength(0);
    expect(outcome.result?.recommendations.bestOverall.clinic).toBeNull();
    expect(outcome.result?.recommendations.mostAffordable.clinic).toBeNull();
    expect(outcome.result?.recommendations.nearest.clinic).toBeNull();
    expect(outcome.result?.warnings.some((w) => w.toLowerCase().includes('no suitable'))).toBe(true);
  });

  it('Scenario 6: Clinic is closed -> clinicOpenStatus accurately reports closed while keeping doctor/slots distinct', async () => {
    // Sunday at 21:30 when clinic is Mo-Sa 09:00-18:00
    const sundayNight = new Date(2026, 11, 6, 21, 30, 0);
    expect(evaluateOpeningHoursString('Mo-Sa 09:00-18:00', sundayNight)).toBe('closed');

    const outcome = await runSmartClinicDiscovery({
      specialty: 'General Physician',
      locationSource: 'manual',
      manualQuery: '560038',
      includeInternalDb: false,
      geocodeProviderOverride: mockGeocodeProvider,
      externalDirectoryOverride: makeExternalDirectory([
        {
          id: 'clinic-closed-1',
          name: 'Evening Closed Clinic',
          facilityType: 'clinic',
          doctorName: 'Dr. Mohan Rao',
          doctorCredentialsVerified: true,
          specialization: 'General Physician',
          matchedSpecialties: ['General Physician'],
          address: 'HAL 2nd Stage, Indiranagar',
          lat: 12.975,
          lng: 77.638,
          phone: '+91 80 4000 1111',
          websiteUrl: null,
          bookingUrl: null,
          imageUrl: null,
          operatingHoursText: 'Mo-Sa 09:00-18:00',
          providerOpenNow: false,
          consultationFee: 350,
          bookingMode: 'external_contact',
          providerSource: 'google_places',
          providerVerified: true,
        },
      ]),
      routingProviderOverride: makeRoutingProvider({ '12.9750,77.6380': { km: 1.8, mins: 7 } }),
      now: sundayNight,
    });

    expect(outcome.ok).toBe(true);
    const clinic = outcome.result?.clinics[0];
    expect(clinic?.clinicOpenStatus).toBe('closed');
    expect(clinic?.doctorAvailabilityStatus).toBe('unverified');
    expect(clinic?.appointmentSlotStatus).toBe('booking_unsupported');
  });

  it('Scenario 7: Clinic is open, but doctor unavailable & 0 appointment slots -> three statuses stay separated', async () => {
    const fridayMorning = new Date(2026, 11, 4, 10, 30, 0);

    const outcome = await runSmartClinicDiscovery({
      specialty: 'Dermatologist',
      locationSource: 'manual',
      manualQuery: '560038',
      includeInternalDb: false,
      geocodeProviderOverride: mockGeocodeProvider,
      externalDirectoryOverride: makeExternalDirectory([
        {
          id: 'clinic-open-no-doc',
          name: 'Skin Care Polyclinic',
          facilityType: 'clinic',
          doctorName: 'Dr. Meera Krishnan',
          doctorCredentialsVerified: true,
          specialization: 'Dermatologist',
          matchedSpecialties: ['Dermatologist'],
          address: 'CMH Road, Indiranagar',
          lat: 12.977,
          lng: 77.64,
          phone: '+91 80 4999 2222',
          websiteUrl: 'https://skincarepoly.example.com',
          bookingUrl: null,
          imageUrl: null,
          operatingHoursText: 'Mo-Sa 09:00-20:00',
          providerOpenNow: true,
          consultationFee: 600,
          bookingMode: 'medimate_live',
          providerSource: 'google_places',
          providerVerified: true,
          externalDoctorAvailable: false,
          externalSlotsCount: 0,
        },
      ]),
      routingProviderOverride: makeRoutingProvider({ '12.9770,77.6400': { km: 1.0, mins: 5 } }),
      now: fridayMorning,
    });

    const clinic = outcome.result?.clinics[0];
    expect(clinic?.clinicOpenStatus).toBe('open');
    expect(clinic?.doctorAvailabilityStatus).toBe('unavailable');
    expect(clinic?.appointmentSlotStatus).toBe('no_slots');
  });

  it('Scenario 8: Consultation fee unavailable -> displays "Fee not available" without estimating', async () => {
    const outcome = await runSmartClinicDiscovery({
      specialty: 'ENT Specialist',
      locationSource: 'manual',
      manualQuery: '560038',
      includeInternalDb: false,
      geocodeProviderOverride: mockGeocodeProvider,
      externalDirectoryOverride: makeExternalDirectory([
        {
          id: 'osm-ent-no-fee',
          name: 'City ENT Centre',
          facilityType: 'clinic',
          doctorName: null,
          doctorCredentialsVerified: false,
          specialization: 'ENT Specialist',
          matchedSpecialties: ['ENT Specialist'],
          address: '12th Main, Indiranagar',
          lat: 12.976,
          lng: 77.639,
          phone: '+91 80 4111 3333',
          websiteUrl: null,
          bookingUrl: null,
          imageUrl: null,
          operatingHoursText: null,
          consultationFee: null,
          bookingMode: 'external_contact',
          providerSource: 'openstreetmap',
          providerVerified: true,
        },
      ]),
      routingProviderOverride: makeRoutingProvider({ '12.9760,77.6390': { km: 1.5, mins: 6 } }),
    });

    const clinic = outcome.result?.clinics[0];
    expect(clinic?.feeStatus).toBe('unavailable');
    expect(clinic?.feeDisplay).toBe('Fee not available');
    expect(clinic?.consultationFee).toBeNull();
    expect(outcome.result?.recommendations.mostAffordable.clinic).toBeNull();
    expect(outcome.result?.recommendations.mostAffordable.unavailableReason).toContain('could not be verified');
  });

  it('Scenario 9: Multiple clinics -> accurately selects Best Overall, Most Affordable (suitable only), and Nearest', async () => {
    const fridayMorning = new Date(2026, 11, 4, 11, 0, 0);

    const outcome = await runSmartClinicDiscovery({
      specialty: 'Dermatologist',
      locationSource: 'manual',
      manualQuery: '560038',
      includeInternalDb: false,
      geocodeProviderOverride: mockGeocodeProvider,
      externalDirectoryOverride: makeExternalDirectory([
        // Clinic 1: Nearest specialist (0.7 km), open, fee ₹900
        {
          id: 'derm-nearest',
          name: 'DermaFirst Premium Clinic',
          facilityType: 'clinic',
          doctorName: 'Dr. Neha Kapoor',
          doctorCredentialsVerified: true,
          specialization: 'Dermatologist',
          matchedSpecialties: ['Dermatologist'],
          address: '80 Feet Road, Indiranagar',
          lat: 12.978,
          lng: 77.641,
          phone: '+91 80 4100 0001',
          websiteUrl: null,
          bookingUrl: null,
          imageUrl: null,
          operatingHoursText: 'Mo-Sa 09:00-19:00',
          providerOpenNow: true,
          consultationFee: 900,
          bookingMode: 'medimate_live',
          providerSource: 'medimate_verified',
          providerVerified: true,
          externalDoctorAvailable: true,
          externalSlotsCount: 4,
        },
        // Clinic 2: Most affordable suitable specialist (₹350), open, 3.1 km
        {
          id: 'derm-affordable',
          name: 'Community Skin & Care Clinic',
          facilityType: 'clinic',
          doctorName: 'Dr. Arun Kulkarni',
          doctorCredentialsVerified: true,
          specialization: 'Dermatologist',
          matchedSpecialties: ['Dermatologist'],
          address: 'Domlur Layout, Bengaluru',
          lat: 12.961,
          lng: 77.638,
          phone: '+91 80 4100 0002',
          websiteUrl: null,
          bookingUrl: null,
          imageUrl: null,
          operatingHoursText: 'Mo-Sa 09:00-19:00',
          providerOpenNow: true,
          consultationFee: 350,
          bookingMode: 'medimate_live',
          providerSource: 'medimate_verified',
          providerVerified: true,
          externalDoctorAvailable: true,
          externalSlotsCount: 6,
        },
        // Clinic 3: Unrelated specialty (Cardiologist) with lower fee ₹200 & closest 0.3 km — MUST NOT win Most Affordable or Nearest
        {
          id: 'unrelated-cardio',
          name: 'Metro Heart Centre',
          facilityType: 'hospital',
          doctorName: 'Dr. S. Iyer',
          doctorCredentialsVerified: true,
          specialization: 'Cardiologist',
          matchedSpecialties: ['Cardiologist'],
          address: 'Indiranagar 100ft Rd',
          lat: 12.979,
          lng: 77.64,
          phone: '+91 80 4100 0003',
          websiteUrl: null,
          bookingUrl: null,
          imageUrl: null,
          operatingHoursText: 'Mo-Su 00:00-23:59',
          providerOpenNow: true,
          consultationFee: 200,
          bookingMode: 'external_contact',
          providerSource: 'google_places',
          providerVerified: true,
        },
      ]),
      routingProviderOverride: makeRoutingProvider({
        '12.9780,77.6410': { km: 0.7, mins: 4 },
        '12.9610,77.6380': { km: 3.1, mins: 11 },
        '12.9790,77.6400': { km: 0.3, mins: 2 },
      }),
      now: fridayMorning,
    });

    expect(outcome.ok).toBe(true);
    const recs = outcome.result!.recommendations;
    expect(recs.nearest.clinic?.id).toBe('derm-nearest');
    expect(recs.mostAffordable.clinic?.id).toBe('derm-affordable');
    expect(recs.bestOverall.clinic).not.toBeNull();
    // Unrelated cardiologist must NEVER beat relevant dermatologists
    expect(recs.nearest.clinic?.id).not.toBe('unrelated-cardio');
    expect(recs.mostAffordable.clinic?.id).not.toBe('unrelated-cardio');
    expect(recs.mostAffordable.reasons.join(' ')).toContain('₹350');
    expect(recs.nearest.reasons.join(' ')).toContain('0.7 km');
  });

  it('Scenario 10: Patient selects clinic, grants consent, confirms appointment -> creates real booking + blocks duplicates', async () => {
    const tomorrow = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

    // Check live slots endpoint first
    const slotsRes = await invokeApp('GET', `/api/discovery/slots/${seededDoctorId}/${tomorrow}`);
    expect(slotsRes.status).toBe(200);
    expect(slotsRes.body.success).toBe(true);
    const firstSlot = slotsRes.body.data.slots.find((s: any) => s.available);
    expect(firstSlot).toBeDefined();

    // Without consent -> must fail (400)
    const noConsentRes = await invokeApp('POST', '/api/discovery/book', {
      headers: { Authorization: `Bearer ${patientToken}` },
      body: {
        clinicId: `medimate-${seededDoctorId}`,
        clinicName: 'MediMate City Clinic Indiranagar',
        clinicAddress: 'Indiranagar 100ft Rd, Bengaluru',
        doctorId: seededDoctorId,
        bookingMode: 'medimate_live',
        date: tomorrow,
        timeSlot: firstSlot.time,
        consultationType: 'in_person',
        symptoms: 'Persistent fever',
        consentToShareDetails: false,
      },
    });
    expect(noConsentRes.status).toBe(400);
    expect(noConsentRes.body.success).toBe(false);

    // With consent -> creates real booking and returns MED-... reference
    const bookRes = await invokeApp('POST', '/api/discovery/book', {
      headers: { Authorization: `Bearer ${patientToken}` },
      body: {
        clinicId: `medimate-${seededDoctorId}`,
        clinicName: 'MediMate City Clinic Indiranagar',
        clinicAddress: 'Indiranagar 100ft Rd, Bengaluru',
        doctorId: seededDoctorId,
        bookingMode: 'medimate_live',
        date: tomorrow,
        timeSlot: firstSlot.time,
        consultationType: 'in_person',
        symptoms: 'Persistent fever',
        consentToShareDetails: true,
      },
    });
    expect(bookRes.status).toBe(201);
    expect(bookRes.body.success).toBe(true);
    expect(bookRes.body.data.booked).toBe(true);
    expect(bookRes.body.data.bookingReference).toMatch(/^MED-/);

    // Duplicate booking for same patient/doctor/date/slot -> 409 Conflict
    const dupRes = await invokeApp('POST', '/api/discovery/book', {
      headers: { Authorization: `Bearer ${patientToken}` },
      body: {
        clinicId: `medimate-${seededDoctorId}`,
        clinicName: 'MediMate City Clinic Indiranagar',
        clinicAddress: 'Indiranagar 100ft Rd, Bengaluru',
        doctorId: seededDoctorId,
        bookingMode: 'medimate_live',
        date: tomorrow,
        timeSlot: firstSlot.time,
        consultationType: 'in_person',
        consentToShareDetails: true,
      },
    });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.data.errorCode).toBe('DUPLICATE_BOOKING');

    // Clean up test booking row
    execute('DELETE FROM appointments WHERE id = ?', [bookRes.body.data.appointmentId]);
  });

  it('Scenario 11: External booking failure or unsupported provider -> never claims appointment is booked', async () => {
    const tomorrow = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

    // 11A: External clinic without live booking adapter returns external_action_required
    const externalFallback = await submitDiscoveryBooking({
      patientUserId: 'pat-1',
      clinicId: 'osm-clinic-1',
      clinicName: 'Indiranagar Dental Care',
      clinicAddress: '100ft Road, Bengaluru',
      bookingMode: 'external_contact',
      date: tomorrow,
      timeSlot: '11:00 AM',
      consultationType: 'in_person',
      consentToShareDetails: true,
      phone: '+91 80 4123 9988',
      bookingUrl: 'https://indiranagardental.example.com',
    });

    expect(externalFallback.booked).toBe(false);
    expect(externalFallback.status).toBe('external_action_required');
    expect(externalFallback.message.toLowerCase()).toContain('not been booked');
    expect(externalFallback.phone).toBe('+91 80 4123 9988');

    // 11B: Connected provider rejects/fails at submission time -> returns failed
    const failedAdapter = await submitDiscoveryBooking(
      {
        patientUserId: 'pat-1',
        clinicId: 'partner-clinic-1',
        clinicName: 'Partner Diagnostics',
        clinicAddress: 'MG Road, Bengaluru',
        bookingMode: 'external_contact',
        date: tomorrow,
        timeSlot: '12:00 PM',
        consultationType: 'in_person',
        consentToShareDetails: true,
      },
      {
        async submitBooking() {
          return { ok: false, error: 'Upstream EHR timeout' };
        },
      }
    );

    expect(failedAdapter.booked).toBe(false);
    expect(failedAdapter.status).toBe('failed');
    expect(failedAdapter.errorCode).toBe('PROVIDER_BOOKING_FAILED');
    expect(failedAdapter.message).toContain('Upstream EHR timeout');
  });

  it('Scenario 12: Patient reports emergency symptoms -> immediately stops booking flow and advises 112', async () => {
    const emergencyCheck = checkEmergencySymptoms('I am having severe chest pain and trouble breathing');
    expect(emergencyCheck.isEmergency).toBe(true);
    expect(emergencyCheck.message).toContain('112');

    // Requirement analyzer stops normal booking
    const analysis = analyzePatientRequirement('I have crushing chest pain spreading to my left arm');
    expect(analysis.nextStep).toBe('emergency_stop');
    expect(analysis.state.emergencyDetected).toBe(true);
    expect(analysis.state.stage).toBe('emergency');

    // Discovery engine blocks clinic search on emergency symptoms
    const searchBlocked = await runSmartClinicDiscovery({
      symptoms: 'severe bleeding and unconsciousness',
      locationSource: 'manual',
      manualQuery: '560038',
      geocodeProviderOverride: mockGeocodeProvider,
    });
    expect(searchBlocked.ok).toBe(false);
    expect(searchBlocked.errorCode).toBe('EMERGENCY_DETECTED');
    expect(searchBlocked.emergency?.message).toContain('112');

    // Sakhi chat endpoint stops discovery and instructs immediate emergency care (112)
    const chatRes = await invokeApp('POST', '/api/sakhi/chat', {
      headers: { Authorization: `Bearer ${patientToken}` },
      body: {
        message: 'I want to book an appointment because I have severe chest pain and cannot breathe',
      },
    });
    expect(chatRes.status).toBe(200);
    expect(chatRes.body.data.reply).toContain('112');
    expect(chatRes.body.data.discoveryState.stage).toBe('emergency');
    expect(chatRes.body.data.actions.some((a: any) => a.type === 'request_location_choice')).toBe(false);
  });

  it('Scenario 13: No clinic within 6 km -> automatically extends search distance & falls back to actual-location hospitals', async () => {
    const radiiSeen: number[] = [];
    const radiusExpandingProvider: ExternalClinicDirectoryProvider = {
      async searchNearby({ radiusMeters, allowGeneralFallback }) {
        radiiSeen.push(radiusMeters);
        if (!allowGeneralFallback && radiusMeters < 30000) {
          return [];
        }
        if (!allowGeneralFallback && radiusMeters >= 30000) {
          return [
            {
              id: 'extended-eye-1',
              name: 'Regional Eye Institute',
              facilityType: 'hospital',
              doctorName: null,
              doctorCredentialsVerified: false,
              specialization: 'Ophthalmologist',
              matchedSpecialties: ['Ophthalmologist'],
              address: 'Outer Ring Road, Bengaluru',
              lat: 12.925,
              lng: 77.675,
              phone: '+91 80 4222 1111',
              websiteUrl: null,
              bookingUrl: null,
              imageUrl: null,
              operatingHoursText: 'Mo-Sa 09:00-19:00',
              providerOpenNow: true,
              consultationFee: null,
              bookingMode: 'external_contact',
              providerSource: 'openstreetmap',
              providerVerified: false,
            },
          ];
        }
        return [];
      },
    };

    const expanded = await runSmartClinicDiscovery({
      specialty: 'Ophthalmologist',
      locationSource: 'manual',
      manualQuery: '560038',
      includeInternalDb: false,
      geocodeProviderOverride: mockGeocodeProvider,
      externalDirectoryOverride: radiusExpandingProvider,
      routingProviderOverride: makeRoutingProvider({ '12.9250,77.6750': { km: 22.5, mins: 38 } }),
    });

    expect(expanded.ok).toBe(true);
    expect(radiiSeen).toContain(6000);
    expect(radiiSeen).toContain(15000);
    expect(radiiSeen).toContain(30000);
    expect(expanded.result?.expandedSearch).toBe(true);
    expect(expanded.result?.searchRadiusKm).toBe(30);
    expect(expanded.result?.clinics).toHaveLength(1);
    expect(expanded.result?.warnings.some(w => w.includes('Extended search distance to 30 km'))).toBe(true);

    // Stage 3 fallback: only general hospital found at actual location when allowGeneralFallback is true
    const generalFallbackProvider: ExternalClinicDirectoryProvider = {
      async searchNearby({ allowGeneralFallback }) {
        if (!allowGeneralFallback) return [];
        return [
          {
            id: 'actual-loc-hosp',
            name: 'Indiranagar Multi-Specialty Hospital',
            facilityType: 'hospital',
            doctorName: null,
            doctorCredentialsVerified: false,
            specialization: 'General Care / Multi-Specialty',
            matchedSpecialties: ['General Care / Multi-Specialty'],
            address: 'Indiranagar, Bengaluru',
            lat: 12.978,
            lng: 77.641,
            phone: '+91 80 4333 4444',
            websiteUrl: null,
            bookingUrl: null,
            imageUrl: null,
            operatingHoursText: '24/7',
            providerOpenNow: true,
            consultationFee: null,
            bookingMode: 'external_contact',
            providerSource: 'openstreetmap',
            providerVerified: false,
          },
        ];
      },
    };

    const fallbackRes = await runSmartClinicDiscovery({
      specialty: 'Ophthalmologist',
      locationSource: 'manual',
      manualQuery: '560038',
      includeInternalDb: false,
      geocodeProviderOverride: mockGeocodeProvider,
      externalDirectoryOverride: generalFallbackProvider,
      routingProviderOverride: makeRoutingProvider({ '12.9780,77.6410': { km: 1.1, mins: 4 } }),
    });

    expect(fallbackRes.ok).toBe(true);
    expect(fallbackRes.result?.expandedSearch).toBe(true);
    expect(fallbackRes.result?.fallbackUsed).toBe(true);
    expect(fallbackRes.result?.clinics[0].id).toBe('actual-loc-hosp');
  });

  it('Scenario 14: Late-evening slot check looks ahead to next available day & autoNext endpoint shifts date', async () => {
    // 2026-12-04 22:45 IST (17:15 UTC) — all today's slots (09:00-16:30) have passed
    const lateNight = new Date('2026-12-04T17:15:00.000Z');
    const availability = evaluateClinicAvailability(
      {
        id: `medimate-${seededDoctorId}`,
        name: 'Apollo Health City',
        facilityType: 'practice',
        doctorId: seededDoctorId,
        doctorName: 'Dr. Ramesh Patil',
        doctorCredentialsVerified: true,
        specialization: 'General Physician',
        matchedSpecialties: ['General Physician'],
        address: 'Jayanagar, Bengaluru',
        lat: 12.9308,
        lng: 77.5838,
        phone: null,
        websiteUrl: null,
        bookingUrl: null,
        imageUrl: null,
        operatingHoursText: 'Mo-Sa 09:00-17:30',
        consultationFee: 500,
        bookingMode: 'medimate_live',
        providerSource: 'medimate_verified',
        providerVerified: true,
      },
      lateNight
    );

    expect(availability.doctorAvailabilityStatus).toBe('available');
    expect(availability.appointmentSlotStatus).toBe('slots_available');
    expect(availability.availableSlotsCount).toBeGreaterThan(0);
    expect(availability.nextAvailableSlot).toBe('2026-12-05 09:00');

    // Also verify ?autoNext=1 shifts forward when the requested date has no active schedule
    const tomorrowDate = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const tomorrowStr = tomorrowDate.toISOString().split('T')[0];
    const tomorrowDow = new Date(`${tomorrowStr}T00:00:00`).getDay();
    const availId = `test-inactive-${Date.now()}`;
    execute(
      `INSERT INTO doctor_availability (id, doctor_id, day_of_week, start_time, end_time, slot_duration, is_active)
       VALUES (?, ?, ?, '09:00', '17:00', 30, 0)`,
      [availId, seededDoctorId, tomorrowDow]
    );
    try {
      const autoNextRes = await invokeApp('GET', `/api/discovery/slots/${seededDoctorId}/${tomorrowStr}?autoNext=1`);
      expect(autoNextRes.status).toBe(200);
      expect(autoNextRes.body.success).toBe(true);
      expect(autoNextRes.body.data.shiftedFromRequestedDate).toBe(true);
      expect(autoNextRes.body.data.resolvedDate).not.toBe(tomorrowStr);
      expect(autoNextRes.body.data.slots.some((s: any) => s.available)).toBe(true);
    } finally {
      execute('DELETE FROM doctor_availability WHERE id = ?', [availId]);
    }
  });

  it('Scenario 15: Non-Bengaluru search never leaks seeded Bengaluru doctors & preserves routePolyline + ratings', async () => {
    const delhiGeoProvider: GeocodeProvider = {
      async suggest() {
        return [];
      },
      async geocode() {
        return {
          source: 'manual',
          consentGranted: false,
          lat: 28.6139,
          lng: 77.209,
          label: 'Connaught Place, New Delhi',
          city: 'New Delhi',
          pincode: '110001',
        };
      },
      async reverse() {
        return 'Connaught Place, New Delhi';
      },
    };

    const emptyExt: ExternalClinicDirectoryProvider = {
      async searchNearby() {
        return [];
      },
    };

    // With no local clinics near New Delhi, seeded Bengaluru doctors MUST NOT leak in!
    const emptyDelhi = await runSmartClinicDiscovery({
      specialty: 'Dermatologist',
      locationSource: 'manual',
      manualQuery: 'New Delhi',
      includeInternalDb: true,
      geocodeProviderOverride: delhiGeoProvider,
      externalDirectoryOverride: emptyExt,
      routingProviderOverride: makeRoutingProvider({}),
    });
    expect(emptyDelhi.ok).toBe(true);
    expect(emptyDelhi.result?.clinics.some(c => /bengaluru|ananya|ramesh patil/i.test(`${c.name} ${c.address} ${c.doctorName || ''}`))).toBe(false);

    // When real external clinics are returned in New Delhi, rating + googleMapsUri + routePolyline are passed through
    const delhiWithPlaces = await runSmartClinicDiscovery({
      specialty: 'General Physician',
      locationSource: 'manual',
      manualQuery: 'New Delhi',
      includeInternalDb: true,
      geocodeProviderOverride: delhiGeoProvider,
      externalDirectoryOverride: makeExternalDirectory([
        {
          id: 'gplace-aiims-delhi',
          name: 'AIIMS New Delhi OPD',
          facilityType: 'hospital',
          doctorName: null,
          doctorCredentialsVerified: false,
          specialization: 'General Physician',
          matchedSpecialties: ['General Physician'],
          address: 'Ansari Nagar, New Delhi 110029',
          lat: 28.5672,
          lng: 77.21,
          phone: '+91 11 2658 8500',
          websiteUrl: 'https://www.aiims.edu',
          bookingUrl: null,
          imageUrl: null,
          operatingHoursText: '24/7',
          providerOpenNow: true,
          consultationFee: null,
          bookingMode: 'external_contact',
          providerSource: 'google_places',
          providerVerified: true,
          rating: 4.5,
          userRatingCount: 4120,
          googleMapsUri: 'https://maps.google.com/?cid=aiims-delhi',
        },
      ]),
      routingProviderOverride: {
        async computeRoute() {
          return {
            distanceMeters: 6200,
            durationSeconds: 1080,
            summary: 'Via Janpath Rd',
            routePolyline: [
              [28.6139, 77.209],
              [28.59, 77.211],
              [28.5672, 77.21],
            ],
          };
        },
      },
    });

    expect(delhiWithPlaces.ok).toBe(true);
    expect(delhiWithPlaces.result?.clinics.length).toBe(1);
    const delhiClinic = delhiWithPlaces.result!.clinics[0];
    expect(delhiClinic.id).toBe('gplace-aiims-delhi');
    expect(delhiClinic.rating).toBe(4.5);
    expect(delhiClinic.userRatingCount).toBe(4120);
    expect(delhiClinic.googleMapsUri).toBe('https://maps.google.com/?cid=aiims-delhi');
    expect(delhiClinic.routePolyline).toHaveLength(3);
  });
});
