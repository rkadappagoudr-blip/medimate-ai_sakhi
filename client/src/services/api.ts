const API_BASE = (import.meta.env.VITE_API_URL ? `${import.meta.env.VITE_API_URL.replace(/\/$/, '')}/api` : '/api');

export function getAuthHeaders(): HeadersInit {
  const token = localStorage.getItem('medimate_access_token');
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

let refreshPromise: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;
  const refreshToken = localStorage.getItem('medimate_refresh_token');
  if (!refreshToken) return null;

  refreshPromise = (async () => {
    try {
      const res = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
      if (!res.ok) return null;
      const json = await res.json().catch(() => ({}));
      const newAccess = json?.data?.accessToken;
      const newRefresh = json?.data?.refreshToken;
      if (newAccess) {
        localStorage.setItem('medimate_access_token', newAccess);
        if (newRefresh) localStorage.setItem('medimate_refresh_token', newRefresh);
        return newAccess;
      }
      return null;
    } catch {
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

export async function request<T>(endpoint: string, options: RequestInit = {}, _retried = false): Promise<T> {
  const token = localStorage.getItem('medimate_access_token');
  const headers = {
    ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers,
  };

  const response = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers,
  });

  // Automatically refresh expired access tokens once without disrupting data fetching
  if (response.status === 401 && !_retried && !endpoint.startsWith('/auth/login') && !endpoint.startsWith('/auth/refresh')) {
    const newToken = await refreshAccessToken();
    if (newToken) {
      return request<T>(endpoint, options, true);
    }
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || 'Network or request error');
  }
  return data;
}

export const api = {
  // Auth
  login: (data: any) => request<any>('/auth/login', { method: 'POST', body: JSON.stringify(data) }),
  register: (data: any) => request<any>('/auth/register', { method: 'POST', body: JSON.stringify(data) }),
  getMe: () => request<any>('/auth/me'),
  updateAccount: (data: { fullName?: string; phone?: string }) =>
    request<any>('/auth/me', { method: 'PUT', body: JSON.stringify(data) }),
  switchRole: (role: string) => request<any>('/auth/me/role', { method: 'PUT', body: JSON.stringify({ role }) }),
  forgotPassword: (email: string) => request<any>('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) }),

  // Patients
  getPatientProfile: () => request<any>('/patients'),
  updatePatientProfile: (data: any) => request<any>('/patients', { method: 'PUT', body: JSON.stringify(data) }),
  getVitals: () => request<any>('/patients/vitals'),
  saveVitals: (data: { bp?: string; pulse?: string; sugar?: string; spo2?: string; temp?: string }) =>
    request<any>('/patients/vitals', { method: 'POST', body: JSON.stringify(data) }),
  getAccessibility: () => request<any>('/patients/accessibility'),
  updateAccessibility: (data: any) => request<any>('/patients/accessibility', { method: 'PUT', body: JSON.stringify(data) }),

  // Documents
  getDocuments: (category?: string, search?: string) => {
    const params = new URLSearchParams();
    if (category) params.append('category', category);
    if (search) params.append('search', search);
    return request<any>(`/documents?${params.toString()}`);
  },
  uploadDocument: (formData: FormData) => request<any>('/documents/upload', { method: 'POST', body: formData }),
  deleteDocument: (id: string) => request<any>(`/documents/${id}`, { method: 'DELETE' }),
  getDocumentUrl: (id: string, mode: 'view' | 'download' = 'view') => {
    const token = localStorage.getItem('medimate_access_token');
    return `${API_BASE}/documents/${encodeURIComponent(id)}/${mode}${token ? `?token=${encodeURIComponent(token)}` : ''}`;
  },

  // Medical Reports
  getReports: () => request<any>('/reports'),
  getReport: (id: string) => request<any>(`/reports/${id}`),
  uploadReport: (formData: FormData) => request<any>('/reports/upload', { method: 'POST', body: formData }),
  summarizeReport: (id: string, language: 'en' | 'kn' = 'en') =>
    request<any>(`/reports/${id}/summarize`, {
      method: 'POST',
      body: JSON.stringify({ language }),
    }),
  deleteReport: (id: string) => request<any>(`/reports/${id}`, { method: 'DELETE' }),

  // Medications
  getMedications: () => request<any>('/medications'),
  getTodaySchedule: () => request<any>('/medications/today'),
  addMedication: (data: any) => request<any>('/medications', { method: 'POST', body: JSON.stringify(data) }),
  updateMedication: (id: string, data: any) => request<any>(`/medications/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  recordMedicationEvent: (id: string, data: any) => request<any>(`/medications/${id}/events`, { method: 'POST', body: JSON.stringify(data) }),
  deleteMedication: (id: string) => request<any>(`/medications/${id}`, { method: 'DELETE' }),

  // Appointments
  getAppointments: () => request<any>('/appointments'),
  getAvailableSlots: (doctorId: string, date: string) => request<any>(`/appointments/slots/${doctorId}/${date}`),
  bookAppointment: (data: any) => request<any>('/appointments', { method: 'POST', body: JSON.stringify(data) }),
  cancelAppointment: (id: string, reason?: string) => request<any>(`/appointments/${id}/cancel`, { method: 'PUT', body: JSON.stringify({ reason }) }),
  deleteAppointment: (id: string) => request<any>(`/appointments/${id}`, { method: 'DELETE' }),
  respondToAppointment: (id: string, action: 'accept' | 'reject', reason?: string) =>
    request<any>(`/appointments/${id}/respond`, { method: 'PUT', body: JSON.stringify({ action, reason }) }),

  // Doctors
  getDoctors: () => request<any>('/doctors'),
  getDoctor: (id: string) => request<any>(`/doctors/${id}`),
  getDoctorProfile: () => request<any>('/doctors/profile/me'),
  updateDoctorProfile: (data: any) => request<any>('/doctors/profile', { method: 'PUT', body: JSON.stringify(data) }),
  getDoctorQueue: () => request<any>('/doctors/queue'),
  getDoctorAttendanceStats: () => request<any>('/doctors/attendance-stats'),
  getDoctorAvailability: () => request<any>('/doctors/availability/me'),
  setDoctorAvailability: (data: any) => request<any>('/doctors/availability', { method: 'POST', body: JSON.stringify(data) }),

  // Guardians
  getMyGuardians: () => request<any>('/guardians/my-guardians'),
  getMyPatients: () => request<any>('/guardians/my-patients'),
  inviteGuardian: (data: any) => request<any>('/guardians/invite', { method: 'POST', body: JSON.stringify(data) }),
  sendPatientRequest: (data: any) => request<any>('/guardians/request-patient', { method: 'POST', body: JSON.stringify(data) }),
  respondToGuardianRequest: (id: string, action: 'accept' | 'reject') =>
    request<any>(`/guardians/requests/${id}/respond`, { method: 'POST', body: JSON.stringify({ action }) }),
  getGuardianPendingRequests: () => request<any>('/guardians/pending-requests'),
  getPatientRecords: (patientUserId: string) => request<any>(`/guardians/patient/${patientUserId}/records`),
  getCareNotes: (patientUserId: string) => request<any>(`/guardians/care-notes/${patientUserId}`),
  addCareNote: (patientUserId: string, note: string) =>
    request<any>('/guardians/care-notes', { method: 'POST', body: JSON.stringify({ patientUserId, note }) }),
  deleteCareNote: (id: string) => request<any>(`/guardians/care-notes/${id}`, { method: 'DELETE' }),
  removeGuardian: (id: string) => request<any>(`/guardians/${id}`, { method: 'DELETE' }),

  // Consultations & Prescriptions
  createConsultation: (data: any) => request<any>('/consultations', { method: 'POST', body: JSON.stringify(data) }),
  getConsultation: (appointmentId: string) => request<any>(`/consultations/appointment/${appointmentId}`),
  sendRecordsToDoctor: (data: any) => request<any>('/consultations/send-to-doctor', { method: 'POST', body: JSON.stringify(data) }),

  // Notifications
  getNotifications: () => request<any>('/notifications'),
  markNotificationRead: (id: string) => request<any>(`/notifications/${id}/read`, { method: 'PUT' }),
  markAllNotificationsRead: () => request<any>('/notifications/read-all', { method: 'PUT' }),
  getUnreadNotificationCount: () => request<any>('/notifications/unread-count'),

  // Sakhi AI
  chatSakhi: (message: string, context?: any, language?: string) =>
    request<any>('/sakhi/chat', { method: 'POST', body: JSON.stringify({ message, context, language }) }),
  transcribeSakhiAudio: (audioBlob: Blob, language: 'en' | 'kn' = 'en') => {
    const formData = new FormData();
    formData.append('audio', audioBlob, 'voice-query.webm');
    formData.append('language', language);
    return request<any>('/sakhi/transcribe', { method: 'POST', body: formData });
  },
  explainReportWithSakhi: (reportId: string, language: 'en' | 'kn' = 'en') =>
    request<any>(`/sakhi/explain-report/${reportId}`, {
      method: 'POST',
      body: JSON.stringify({ language }),
    }),
  getSakhiSession: (sessionId?: string, language?: 'en' | 'kn') => {
    const qs = new URLSearchParams();
    if (sessionId) qs.set('sessionId', sessionId);
    if (language) qs.set('language', language);
    const suffix = qs.toString();
    return request<any>(`/sakhi/session${suffix ? `?${suffix}` : ''}`);
  },
  getSakhiSessions: (language?: 'en' | 'kn') =>
    request<any>(`/sakhi/sessions${language ? `?language=${language}` : ''}`),
  deleteSakhiSession: (sessionId: string) =>
    request<any>(`/sakhi/sessions/${sessionId}`, { method: 'DELETE' }),
  uploadSakhiFile: (formData: FormData) =>
    request<any>('/sakhi/upload', { method: 'POST', body: formData }),
  resetSakhiSession: (language: 'en' | 'kn' = 'en') =>
    request<any>('/sakhi/session/reset', {
      method: 'POST',
      body: JSON.stringify({ language }),
    }),
  getSakhiAuditLogs: () => request<any>('/sakhi/audit-logs'),

  // Personal Assistant Contacts & Reminders
  getContacts: () => request<any>('/assistant/contacts'),
  createContact: (data: { name: string; relation?: string; phone: string; email?: string; notes?: string }) =>
    request<any>('/assistant/contacts', { method: 'POST', body: JSON.stringify(data) }),
  deleteContact: (id: string) => request<any>(`/assistant/contacts/${id}`, { method: 'DELETE' }),

  getReminders: () => request<any>('/assistant/reminders'),
  createReminder: (data: { title: string; remindAt: string; description?: string; repeatRule?: string }) =>
    request<any>('/assistant/reminders', { method: 'POST', body: JSON.stringify(data) }),
  updateReminder: (id: string, data: any) =>
    request<any>(`/assistant/reminders/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteReminder: (id: string) => request<any>(`/assistant/reminders/${id}`, { method: 'DELETE' }),

  // Sakhi Smart Healthcare Discovery & Booking
  getDiscoveryConfig: () => request<any>('/discovery/config'),
  suggestLocations: (q: string) => request<any>(`/discovery/locations/suggest?q=${encodeURIComponent(q)}`),
  reverseGeocode: (lat: number, lng: number, consentGranted: boolean) =>
    request<any>('/discovery/locations/reverse', {
      method: 'POST',
      body: JSON.stringify({ lat, lng, consentGranted }),
    }),
  searchClinics: (data: {
    symptoms?: string;
    specialty?: string;
    locationSource: 'geolocation' | 'manual';
    consentGranted?: boolean;
    lat?: number;
    lng?: number;
    manualQuery?: string;
    travelMode?: 'driving' | 'walking' | 'two_wheeler';
    radiusMeters?: number;
  }) => request<any>('/discovery/search', { method: 'POST', body: JSON.stringify(data) }),
  getDiscoverySlots: (doctorId: string, date: string, autoNext = false) =>
    request<any>(`/discovery/slots/${doctorId}/${date}${autoNext ? '?autoNext=1' : ''}`),
  bookDiscoveredAppointment: (data: any) =>
    request<any>('/discovery/book', { method: 'POST', body: JSON.stringify(data) }),
};

