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

