import React, { useState } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { Mail, Lock, User, Phone, Award, Building, AlertCircle, ArrowLeft } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { Logo } from '../../components/Logo';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import type { UserRole } from '../../../../shared/types';

export const Register: React.FC = () => {
  const [searchParams] = useSearchParams();
  const initialRole = (searchParams.get('role') as UserRole) || 'patient';

  const [role, setRole] = useState<UserRole>(initialRole);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [specialization, setSpecialization] = useState('General Physician');
  const [licenseNumber, setLicenseNumber] = useState('');
  const [clinicName, setClinicName] = useState('');

  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const { register } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    if (password.length < 6) {
      setError('Password must be at least 6 characters long');
      return;
    }

    setIsLoading(true);

    try {
      await register({
        fullName,
        email,
        phone,
        password,
        role,
        specialization: role === 'doctor' ? specialization : undefined,
        licenseNumber: role === 'doctor' ? licenseNumber : undefined,
        clinicName: role === 'doctor' ? clinicName : undefined,
      });

      if (role === 'patient') navigate('/onboarding');
      else if (role === 'guardian') navigate('/guardian/dashboard');
      else if (role === 'doctor') navigate('/doctor/dashboard');
    } catch (err: any) {
      setError(err.message || 'Registration failed. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-transparent flex flex-col justify-center items-center p-4 relative">
      <div className="w-full max-w-lg bg-white rounded-3xl border border-midnight-100 shadow-xl p-8 relative">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-midnight-500 hover:text-midnight-900 mb-6 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Role Selection
        </Link>

        <div className="text-center mb-6">
          <Logo size="md" className="justify-center" />
          <h2 className="mt-4 text-2xl font-bold text-midnight-950">Create an Account</h2>
          <p className="text-xs text-midnight-500 mt-1">
            Register as a {role} on MediMate AI
          </p>
        </div>

        {/* Role toggle */}
        <div className="grid grid-cols-3 gap-1 bg-midnight-50 p-1 rounded-2xl mb-6">
          {(['patient', 'guardian', 'doctor'] as UserRole[]).map(r => (
            <button
              key={r}
              type="button"
              onClick={() => setRole(r)}
              className={`py-2 text-xs font-bold rounded-xl capitalize transition-all ${
                role === r
                  ? 'bg-white text-midnight-950 shadow-sm'
                  : 'text-midnight-500 hover:text-midnight-900'
              }`}
            >
              {r}
            </button>
          ))}
        </div>

        {error && (
          <div className="mb-4 flex items-center gap-2 p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <Input
            label="Full Name"
            type="text"
            required
            icon={<User className="w-4 h-4" />}
            placeholder="Sunita Rao"
            value={fullName}
            onChange={e => setFullName(e.target.value)}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <Input
              label="Email Address"
              type="email"
              required
              icon={<Mail className="w-4 h-4" />}
              placeholder="sunita@example.com"
              value={email}
              onChange={e => setEmail(e.target.value)}
            />

            <Input
              label="Phone Number"
              type="tel"
              icon={<Phone className="w-4 h-4" />}
              placeholder="+91 98765 43210"
              value={phone}
              onChange={e => setPhone(e.target.value)}
            />
          </div>

          {role === 'doctor' && (
            <div className="space-y-3.5 p-3.5 rounded-2xl bg-midnight-50/60 border border-midnight-100">
              <div className="text-xs font-bold text-midnight-900">Professional Doctor Credentials</div>
              <Input
                label="Medical Specialty"
                type="text"
                required
                icon={<Award className="w-4 h-4" />}
                placeholder="Cardiologist, Neurologist, etc."
                value={specialization}
                onChange={e => setSpecialization(e.target.value)}
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <Input
                  label="Medical License Number"
                  type="text"
                  required
                  placeholder="e.g. KA-MED-12345"
                  value={licenseNumber}
                  onChange={e => setLicenseNumber(e.target.value)}
                />
                <Input
                  label="Hospital / Clinic Name"
                  type="text"
                  icon={<Building className="w-4 h-4" />}
                  placeholder="Apollo, Fortis, etc."
                  value={clinicName}
                  onChange={e => setClinicName(e.target.value)}
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <Input
              label="Password"
              type="password"
              required
              icon={<Lock className="w-4 h-4" />}
              placeholder="Min 6 characters"
              value={password}
              onChange={e => setPassword(e.target.value)}
            />

            <Input
              label="Confirm Password"
              type="password"
              required
              icon={<Lock className="w-4 h-4" />}
              placeholder="Re-enter password"
              value={confirmPassword}
              onChange={e => setConfirmPassword(e.target.value)}
            />
          </div>

          <Button type="submit" variant="primary" className="w-full mt-2" isLoading={isLoading}>
            Create {role.toUpperCase()} Account
          </Button>
        </form>

        <div className="mt-6 text-center text-xs text-midnight-600">
          Already have an account?{' '}
          <Link to={`/login?role=${role}`} className="font-bold text-teal-600 hover:underline">
            Sign in here
          </Link>
        </div>
      </div>
    </div>
  );
};

