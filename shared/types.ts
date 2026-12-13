// ============================================
// MediMate AI - Shared Type Definitions
// ============================================

// --- User & Auth ---
export type UserRole = 'patient' | 'guardian' | 'doctor';

export interface User {
  id: string;
  email: string;
  fullName: string;
  phone?: string;
  roles: UserRole[];
  activeRole: UserRole;
  createdAt: string;
  updatedAt: string;
}

export interface AuthResponse {
  user: User;
  accessToken: string;
  refreshToken: string;
}

export interface RegisterRequest {
  email: string;
  password: string;
  fullName: string;
  phone?: string;
  role: UserRole;
  // Doctor-specific
  specialization?: string;
  licenseNumber?: string;
  clinicName?: string;
}

export interface LoginRequest {
  email: string;
  password: string;
  role: UserRole;
}

// --- Patient Profile ---
export interface PatientProfile {
  id: string;
  userId: string;
  fullName: string;
  dateOfBirth?: string;
  gender?: 'male' | 'female' | 'other' | 'prefer_not_to_say';
  bloodGroup?: string;
  phone?: string;
  email?: string;
  preferredLanguage: string;
  country?: string;
  state?: string;
  city?: string;
  address?: string;
  // Medical
  allergies: string[];
  chronicConditions: string[];
  currentMedications: string[];
  previousSurgeries: string[];
  previousHospitalizations: string[];
  familyMedicalHistory: string[];
  specialNeeds?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  emergencyContactRelation?: string;
  createdAt: string;
  updatedAt: string;
}

// --- Doctor Profile ---
export interface DoctorProfile {
  id: string;
  userId: string;
  fullName: string;
  specialization: string;
  licenseNumber: string;
  clinicName?: string;
  clinicAddress?: string;
  phone?: string;
  email?: string;
  bio?: string;
  experience?: number;
  consultationFee?: number;
  isVerified: boolean;
  availableForOnline: boolean;
  createdAt: string;
  updatedAt: string;
}

// --- Guardian Relationships ---
export type RelationshipType = 'mother' | 'father' | 'daughter' | 'son' | 'spouse' | 'sibling' | 'relative' | 'caregiver';
export type InvitationStatus = 'pending' | 'accepted' | 'rejected' | 'revoked';

export interface GuardianRelationship {
  id: string;
  patientUserId: string;
  guardianUserId: string;
  relationshipType: RelationshipType;
  status: InvitationStatus;
  permissions: GuardianPermissions;
  patientName?: string;
  guardianName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface GuardianPermissions {
  viewProfile: boolean;
  viewReports: boolean;
  viewMedications: boolean;
  viewAppointments: boolean;
  bookAppointments: boolean;
  viewDocuments: boolean;
}

// --- Documents ---
export type DocumentCategory = 
  | 'aadhaar' | 'ration_card' | 'health_insurance'
  | 'prescription' | 'lab_report' | 'ecg_report'
  | 'xray' | 'scan' | 'discharge_summary' | 'other';

export type ProcessingStatus = 'pending' | 'processing' | 'completed' | 'failed';

export interface MedicalDocument {
  id: string;
  patientId: string;
  fileName: string;
  originalName: string;
  category: DocumentCategory;
  mimeType: string;
  fileSize: number;
  uploadDate: string;
  processingStatus: ProcessingStatus;
  extractedText?: string;
  createdAt: string;
}

// --- Medical Reports ---
export interface MedicalReport {
  id: string;
  patientId: string;
  documentId: string;
  reportName: string;
  category: DocumentCategory;
  reportDate?: string;
  uploadDate: string;
  extractedText?: string;
  aiSummary?: string;
  aiSummaryEn?: string;
  aiSummaryKn?: string;
  findings?: string;
  processingStatus: ProcessingStatus;
  createdAt: string;
}

// --- Medications ---
export type MedicationFrequency = 'once_daily' | 'twice_daily' | 'thrice_daily' | 'four_times_daily' | 'as_needed' | 'weekly' | 'custom';
export type DoseStatus = 'taken' | 'skipped' | 'missed' | 'pending';

export interface Medication {
  id: string;
  patientId: string;
  name: string;
  dosage: string;
  frequency: MedicationFrequency;
  scheduledTimes: string[]; // HH:MM format
  startDate: string;
  endDate?: string;
  prescribedBy?: string;
  instructions?: string;
  reminderEnabled: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MedicationEvent {
  id: string;
  medicationId: string;
  scheduledTime: string;
  status: DoseStatus;
  takenAt?: string;
  notes?: string;
  createdAt: string;
}

// --- Appointments ---
export type AppointmentStatus = 'pending' | 'confirmed' | 'completed' | 'cancelled' | 'rescheduled';
export type ConsultationType = 'in_person' | 'online';

export interface Appointment {
  id: string;
  patientId: string;
  doctorId: string;
  bookedBy: string; // userId who booked
  date: string;
  timeSlot: string;
  consultationType: ConsultationType;
  status: AppointmentStatus;
  symptoms?: string;
  notes?: string;
  followUpInstructions?: string;
  doctorName?: string;
  doctorSpecialization?: string;
  patientName?: string;
  cancelledAt?: string;
  cancelReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DoctorAvailability {
  id: string;
  doctorId: string;
  dayOfWeek: number; // 0=Sunday, 6=Saturday
  startTime: string;
  endTime: string;
  slotDuration: number; // minutes
  isActive: boolean;
}

export interface TimeSlot {
  time: string;
  available: boolean;
}

// --- Consultations ---
export interface Consultation {
  id: string;
  appointmentId: string;
  doctorId: string;
  patientId: string;
  notes?: string;
  diagnosis?: string;
  assessment?: string;
  followUpDate?: string;
  followUpInstructions?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Prescription {
  id: string;
  consultationId: string;
  doctorId: string;
  patientId: string;
  medications: PrescriptionMedication[];
  notes?: string;
  issuedAt: string;
}

export interface PrescriptionMedication {
  name: string;
  dosage: string;
  frequency: string;
  duration: string;
  instructions?: string;
}

// --- Notifications ---
export type NotificationType = 
  | 'medication_reminder' | 'appointment_reminder' | 'appointment_confirmed'
  | 'appointment_cancelled' | 'report_uploaded' | 'guardian_invitation'
  | 'guardian_accepted' | 'guardian_revoked' | 'general';

export interface Notification {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  isRead: boolean;
  relatedId?: string;
  createdAt: string;
}

// --- Accessibility ---
export type InteractionMode = 'text' | 'voice' | 'voice_text';

export interface AccessibilityPreferences {
  userId: string;
  interactionMode: InteractionMode;
  preferredLanguage: string;
  enableNavigationAnnouncements: boolean;
  enableReadAloud: boolean;
  fontSize: 'normal' | 'large' | 'extra_large';
  highContrast: boolean;
  reducedMotion: boolean;
  speechRate?: number;
  isVoiceMuted?: boolean;
  selectedVoiceName?: string;
  wakeWordEnabled?: boolean;
}

// --- API Responses ---
export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  message?: string;
  error?: string;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

// --- Sakhi Smart Healthcare Discovery & Booking ---
export type TravelMode = 'driving' | 'walking' | 'two_wheeler';
export type ClinicOpenStatus = 'open' | 'closed' | 'unverified';
export type DoctorAvailabilityStatus = 'available' | 'unavailable' | 'unverified';
export type AppointmentSlotStatus = 'slots_available' | 'no_slots' | 'booking_unsupported';
export type FeeStatus = 'verified' | 'unavailable';
export type BookingMode = 'medimate_live' | 'external_contact';

export interface DiscoveryLocation {
  label: string;
  lat: number;
  lng: number;
  source: 'geolocation' | 'manual';
  consentGranted: boolean;
  area?: string;
  city?: string;
  pincode?: string;
}

export interface LocationSuggestion {
  label: string;
  lat: number;
  lng: number;
  city?: string;
  pincode?: string;
  country?: string;
}

export interface DiscoveredClinic {
  id: string;
  name: string;
  facilityType: 'clinic' | 'hospital' | 'practice';
  doctorId?: string;
  doctorName: string | null;
  doctorCredentialsVerified: boolean;
  doctorExperienceYears?: number | null;
  doctorLicenseNumber?: string | null;
  specialization: string;
  matchedSpecialties: string[];
  address: string;
  city?: string;
  pincode?: string;
  lat: number;
  lng: number;
  phone: string | null;
  websiteUrl: string | null;
  bookingUrl: string | null;
  imageUrl: string | null;
  rating?: number | null;
  userRatingCount?: number | null;
  googleMapsUri?: string | null;

  // Strictly separated availability signals
  clinicOpenStatus: ClinicOpenStatus;
  operatingHoursText: string | null;
  doctorAvailabilityStatus: DoctorAvailabilityStatus;
  appointmentSlotStatus: AppointmentSlotStatus;
  availableSlotsCount: number | null;
  nextAvailableSlot: string | null;

  // Road distance & duration (never straight-line dressed as road driving)
  distanceKm: number | null;
  durationMinutes: number | null;
  travelMode: TravelMode;
  distanceStatus: 'verified' | 'unavailable';
  routeSummary: string | null;
  directionsUrl: string;
  routePolyline?: Array<[number, number]>;

  // Fees in INR (₹)
  consultationFee: number | null;
  feeCurrency: 'INR';
  feeStatus: FeeStatus;
  feeDisplay: string;
  additionalChargesNote: string;

  // Booking & provenance
  bookingMode: BookingMode;
  providerSource: 'medimate_verified' | 'google_places' | 'openstreetmap';
  providerVerified: boolean;
}

export interface ClinicRecommendation {
  category: 'best_overall' | 'most_affordable' | 'nearest';
  title: string;
  clinic: DiscoveredClinic | null;
  reasons: string[];
  unavailableReason?: string;
}

export interface DiscoverySearchResult {
  specialty: string;
  specialtyConfidence: 'clear' | 'ambiguous';
  specialtyDisclaimer: string;
  location: DiscoveryLocation;
  travelMode: TravelMode;
  searchRadiusKm?: number;
  expandedSearch?: boolean;
  fallbackUsed?: boolean;
  recommendations: {
    bestOverall: ClinicRecommendation;
    mostAffordable: ClinicRecommendation;
    nearest: ClinicRecommendation;
  };
  clinics: DiscoveredClinic[];
  warnings: string[];
  providerInfo: {
    placesProvider: 'google_places' | 'openstreetmap';
    routingProvider: 'google_routes' | 'osrm';
    googleMapsConfigured?: boolean;
  };
  searchedAt: string;
}

export interface PatientRequirementState {
  stage: 'idle' | 'analyzing_symptoms' | 'awaiting_location' | 'showing_results' | 'emergency';
  symptoms?: string;
  duration?: string;
  severity?: 'mild' | 'moderate' | 'severe';
  priorConsult?: 'yes' | 'no';
  identifiedSpecialty?: string;
  specialtyConfidence?: 'clear' | 'ambiguous';
  specialtyReason?: string;
  askedQuestions?: string[];
  emergencyDetected?: boolean;
  location?: DiscoveryLocation;
}

// --- Sakhi Autonomous Agentic Orchestration & Memory ---
export type AgentPlanStepStatus =
  | 'pending'
  | 'in_progress'
  | 'awaiting_confirmation'
  | 'completed'
  | 'failed';

export interface AgentPlanStep {
  id: string;
  label: string;
  tool?: string;
  status: AgentPlanStepStatus;
  detail?: string;
}

export interface AgentTaskPlan {
  goal: string;
  phase: 'planning' | 'collecting_info' | 'awaiting_confirmation' | 'executing' | 'completed' | 'failed';
  steps: AgentPlanStep[];
  currentStepIndex: number;
}

export interface AppointmentOptionCard {
  optionNumber: number;
  doctorId: string;
  doctorName: string;
  specialization: string;
  clinicName: string;
  clinicAddress: string;
  date: string;
  timeSlot: string;
  availableSlots: string[];
  consultationFee: number | null;
  consultationType: 'in_person' | 'online';
}

export interface PendingAgentConfirmation {
  id: string;
  kind:
    | 'book_appointment'
    | 'cancel_appointment'
    | 'reschedule_appointment'
    | 'delete_reminder'
    | 'draft_email';
  title: string;
  summary: string;
  details: Record<string, any>;
}

export interface AgentTaskState {
  workflow:
    | 'idle'
    | 'direct_booking'
    | 'reschedule_appointment'
    | 'cancel_appointment'
    | 'visit_preparation'
    | 'hospital_booking';
  specialty?: string;
  preferredDate?: string;
  preferredTime?: string;
  symptoms?: string;
  consultationType?: 'in_person' | 'online';
  candidateOptions?: AppointmentOptionCard[];
  selectedOption?: AppointmentOptionCard;
  targetAppointmentId?: string;
  lastBookedAppointmentId?: string;
  lastBookedReference?: string;
  pendingConfirmation?: PendingAgentConfirmation | null;
  visitPrepNotes?: string;
}

export interface AgentAuditRecord {
  id: string;
  action: string;
  resourceType?: string;
  resourceId?: string;
  details?: string;
  createdAt: string;
}


