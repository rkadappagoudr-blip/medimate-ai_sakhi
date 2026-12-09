import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { AccessibilityProvider } from './contexts/AccessibilityContext';
import { SakhiProvider } from './contexts/SakhiContext';
import { AppLayout } from './components/layout/AppLayout';
import { MedicalBackground } from './components/layout/MedicalBackground';
import { SakhiPage } from './pages/patient/SakhiPage';

// Auth Pages
import { RoleSelection } from './pages/auth/RoleSelection';
import { Login } from './pages/auth/Login';
import { Register } from './pages/auth/Register';
import { ForgotPassword } from './pages/auth/ForgotPassword';
import { Onboarding } from './pages/auth/Onboarding';

// Patient Pages
import { PatientDashboard } from './pages/patient/Dashboard';
import { PatientProfilePage } from './pages/patient/Profile';
import { DocumentsPage } from './pages/patient/Documents';
import { ReportsPage } from './pages/patient/Reports';
import { MedicationsPage } from './pages/patient/Medications';
import { AppointmentsPage } from './pages/patient/Appointments';
import { ConsultDoctorPage } from './pages/patient/ConsultDoctor';
import { ClinicMapPage } from './pages/patient/ClinicMapPage';
import { DietPage } from './pages/patient/Diet';
import { MyGuardiansPage } from './pages/patient/MyGuardians';

// Guardian Pages
import { GuardianDashboard } from './pages/guardian/Dashboard';
import { GuardianPatientRecordsPage } from './pages/guardian/PatientRecords';
import { CareCoordinationPage } from './pages/guardian/CareCoordination';
import { GuardianProfilePage } from './pages/guardian/Profile';

// Doctor Pages
import { DoctorDashboard } from './pages/doctor/Dashboard';
import { DoctorPatientRecordsPage } from './pages/doctor/PatientRecords';
import { DoctorConsultationsPage } from './pages/doctor/Consultations';
import { DoctorProfilePage } from './pages/doctor/Profile';

// Protected Route Guard
const ProtectedRoute: React.FC<{ children: React.ReactNode; allowedRole?: string }> = ({
  children,
  allowedRole,
}) => {
  const { user, isLoading, isAuthenticated } = useAuth();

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
    return <Navigate to="/login" replace />;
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
          </SakhiProvider>
        </AccessibilityProvider>
      </AuthProvider>
    </BrowserRouter>
  );
};

export default App;

