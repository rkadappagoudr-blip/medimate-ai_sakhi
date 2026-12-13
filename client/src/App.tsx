import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { AccessibilityProvider } from './contexts/AccessibilityContext';
import { SakhiProvider } from './contexts/SakhiContext';
import { AppLayout } from './components/layout/AppLayout';
import { MedicalBackground } from './components/layout/MedicalBackground';

// Auth Pages
import { RoleSelection } from './pages/auth/RoleSelection';
import { Login } from './pages/auth/Login';
import { Register } from './pages/auth/Register';
import { ForgotPassword } from './pages/auth/ForgotPassword';
import { Onboarding } from './pages/auth/Onboarding';

// Lazy-loaded Portal Pages (reduces initial JS payload & speeds up first paint)
const SakhiPage = lazy(() => import('./pages/patient/SakhiPage').then(m => ({ default: m.SakhiPage })));
const PatientDashboard = lazy(() => import('./pages/patient/Dashboard').then(m => ({ default: m.PatientDashboard })));
const PatientProfilePage = lazy(() => import('./pages/patient/Profile').then(m => ({ default: m.PatientProfilePage })));
const DocumentsPage = lazy(() => import('./pages/patient/Documents').then(m => ({ default: m.DocumentsPage })));
const ReportsPage = lazy(() => import('./pages/patient/Reports').then(m => ({ default: m.ReportsPage })));
const MedicationsPage = lazy(() => import('./pages/patient/Medications').then(m => ({ default: m.MedicationsPage })));
const AppointmentsPage = lazy(() => import('./pages/patient/Appointments').then(m => ({ default: m.AppointmentsPage })));
const ConsultDoctorPage = lazy(() => import('./pages/patient/ConsultDoctor').then(m => ({ default: m.ConsultDoctorPage })));
const ClinicMapPage = lazy(() => import('./pages/patient/ClinicMapPage').then(m => ({ default: m.ClinicMapPage })));
const DietPage = lazy(() => import('./pages/patient/Diet').then(m => ({ default: m.DietPage })));
const MyGuardiansPage = lazy(() => import('./pages/patient/MyGuardians').then(m => ({ default: m.MyGuardiansPage })));

const GuardianDashboard = lazy(() => import('./pages/guardian/Dashboard').then(m => ({ default: m.GuardianDashboard })));
const GuardianPatientRecordsPage = lazy(() => import('./pages/guardian/PatientRecords').then(m => ({ default: m.GuardianPatientRecordsPage })));
const CareCoordinationPage = lazy(() => import('./pages/guardian/CareCoordination').then(m => ({ default: m.CareCoordinationPage })));
const GuardianProfilePage = lazy(() => import('./pages/guardian/Profile').then(m => ({ default: m.GuardianProfilePage })));

const DoctorDashboard = lazy(() => import('./pages/doctor/Dashboard').then(m => ({ default: m.DoctorDashboard })));
const DoctorPatientRecordsPage = lazy(() => import('./pages/doctor/PatientRecords').then(m => ({ default: m.DoctorPatientRecordsPage })));
const DoctorConsultationsPage = lazy(() => import('./pages/doctor/Consultations').then(m => ({ default: m.DoctorConsultationsPage })));
const DoctorProfilePage = lazy(() => import('./pages/doctor/Profile').then(m => ({ default: m.DoctorProfilePage })));

const PageLoader: React.FC = () => (
  <div className="min-h-[50vh] flex items-center justify-center">
    <div className="w-8 h-8 border-4 border-teal-500 border-t-transparent rounded-full animate-spin" />
  </div>
);

// Protected Route Guard
const ProtectedRoute: React.FC<{ children: React.ReactNode; allowedRole?: string }> = ({
  children,
  allowedRole,
}) => {
  const { user, isLoading, isAuthenticated } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-brand-light">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-4 border-teal-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-xs font-semibold text-midnight-600">Verifying session...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated || !user) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  if (allowedRole && user.activeRole !== allowedRole) {
    if (user.activeRole === 'patient') return <Navigate to="/patient/dashboard" replace />;
    if (user.activeRole === 'guardian') return <Navigate to="/guardian/dashboard" replace />;
    if (user.activeRole === 'doctor') return <Navigate to="/doctor/dashboard" replace />;
  }

  return <AppLayout>{children}</AppLayout>;
};

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AccessibilityProvider>
          <SakhiProvider>
            <MedicalBackground />
            <Suspense fallback={<PageLoader />}>
            <Routes>
            {/* Public routes */}
            <Route path="/" element={<RoleSelection />} />
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/onboarding" element={<Onboarding />} />

            {/* Patient Portal */}
            <Route
              path="/patient/dashboard"
              element={
                <ProtectedRoute allowedRole="patient">
                  <PatientDashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/patient/profile"
              element={
                <ProtectedRoute allowedRole="patient">
                  <PatientProfilePage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/patient/documents"
              element={
                <ProtectedRoute allowedRole="patient">
                  <DocumentsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/patient/reports"
              element={
                <ProtectedRoute allowedRole="patient">
                  <ReportsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/patient/medications"
              element={
                <ProtectedRoute allowedRole="patient">
                  <MedicationsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/patient/appointments"
              element={
                <ProtectedRoute allowedRole="patient">
                  <AppointmentsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/patient/consult"
              element={
                <ProtectedRoute allowedRole="patient">
                  <ConsultDoctorPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/patient/clinic-map"
              element={
                <ProtectedRoute allowedRole="patient">
                  <ClinicMapPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/patient/diet"
              element={
                <ProtectedRoute allowedRole="patient">
                  <DietPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/patient/guardians"
              element={
                <ProtectedRoute allowedRole="patient">
                  <MyGuardiansPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/patient/sakhi"
              element={
                <ProtectedRoute allowedRole="patient">
                  <SakhiPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/sakhi"
              element={
                <ProtectedRoute>
                  <SakhiPage />
                </ProtectedRoute>
              }
            />

            {/* Guardian Portal */}
            <Route
              path="/guardian/dashboard"
              element={
                <ProtectedRoute allowedRole="guardian">
                  <GuardianDashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/guardian/patients"
              element={
                <ProtectedRoute allowedRole="guardian">
                  <GuardianPatientRecordsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/guardian/care"
              element={
                <ProtectedRoute allowedRole="guardian">
                  <CareCoordinationPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/guardian/profile"
              element={
                <ProtectedRoute allowedRole="guardian">
                  <GuardianProfilePage />
                </ProtectedRoute>
              }
            />

            {/* Doctor Portal */}
            <Route
              path="/doctor/dashboard"
              element={
                <ProtectedRoute allowedRole="doctor">
                  <DoctorDashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/doctor/patients"
              element={
                <ProtectedRoute allowedRole="doctor">
                  <DoctorPatientRecordsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/doctor/consultations"
              element={
                <ProtectedRoute allowedRole="doctor">
                  <DoctorConsultationsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/doctor/profile"
              element={
                <ProtectedRoute allowedRole="doctor">
                  <DoctorProfilePage />
                </ProtectedRoute>
              }
            />

            {/* Catch-all fallback */}
            <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
            </Suspense>
          </SakhiProvider>
        </AccessibilityProvider>
      </AuthProvider>
    </BrowserRouter>
  );
};

export default App;

