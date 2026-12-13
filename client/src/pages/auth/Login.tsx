import React, { useState } from 'react';
import { useNavigate, useSearchParams, Link, useLocation } from 'react-router-dom';
import { Mail, Lock, AlertCircle, ArrowLeft } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { Logo } from '../../components/Logo';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import type { UserRole } from '../../../../shared/types';

export const Login: React.FC = () => {
  const [searchParams] = useSearchParams();
  const initialRole = (searchParams.get('role') as UserRole) || 'patient';

  const [role, setRole] = useState<UserRole>(initialRole);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const navigateAfterLogin = (activeRole: UserRole) => {
    const from = (location.state as { from?: { pathname?: string; search?: string; hash?: string; state?: unknown } })?.from;
    const defaultPath =
      activeRole === 'patient'
        ? '/patient/dashboard'
        : activeRole === 'guardian'
          ? '/guardian/dashboard'
          : '/doctor/dashboard';
    const allowedPath =
      activeRole === 'patient' &&
      typeof from?.pathname === 'string' &&
      from.pathname.startsWith('/patient/') &&
      from.pathname !== '/patient/login';

    navigate(
      allowedPath
        ? { pathname: from!.pathname!, search: from!.search || '', hash: from!.hash || '' }
        : defaultPath,
      allowedPath ? { state: from?.state, replace: true } : undefined
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);

    try {
      await login(email, password, role);
      navigateAfterLogin(role);
    } catch (err: any) {
      setError(err.message || 'Login failed. Please check your credentials.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleDemoFill = (demoRole: UserRole) => {
    setRole(demoRole);
    if (demoRole === 'doctor') {
      setEmail('dr.sharma@medimate.ai');
      setPassword('Doctor@123');
    } else if (demoRole === 'guardian') {
      setEmail('guardian@medimate.ai');
      setPassword('Guardian@123');
    } else {
      setEmail('patient@medimate.ai');
      setPassword('Patient@123');
    }
  };

  const handleQuickLogin = async (demoRole: UserRole) => {
    setError('');
    setIsLoading(true);
    setRole(demoRole);
    const demoEmail = demoRole === 'doctor' ? 'dr.sharma@medimate.ai' : demoRole === 'guardian' ? 'guardian@medimate.ai' : 'patient@medimate.ai';
    const demoPass = demoRole === 'doctor' ? 'Doctor@123' : demoRole === 'guardian' ? 'Guardian@123' : 'Patient@123';
    
    setEmail(demoEmail);
    setPassword(demoPass);

    try {
      await login(demoEmail, demoPass, demoRole);
      navigateAfterLogin(demoRole);
    } catch (err: any) {
      setError(err.message || 'Login failed. Please check your credentials.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-transparent flex flex-col justify-center items-center p-4 text-[#26364A] relative">
      <div className="w-full max-w-md bg-white rounded-3xl border border-[#D7EBFB] shadow-[0_8px_30px_rgba(25,118,210,0.08)] p-8 relative">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1976D2] hover:text-[#0D47A1] mb-6 transition-colors bg-[#EDF6FD] px-3 py-1.5 rounded-full border border-[#D7EBFB]"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Role Selection
        </Link>

        <div className="text-center mb-6">
          <Logo size="md" className="justify-center" />
          <h2 className="mt-4 text-2xl font-black text-[#26364A] tracking-tight">Clinical Portal Login</h2>
          <p className="text-xs text-[#546E7A] mt-1 font-semibold">
            Sign in to access your authorized <span className="text-[#1976D2] uppercase font-bold">{role}</span> records
          </p>
        </div>

        {/* Role toggle tabs */}
        <div className="grid grid-cols-3 gap-1.5 bg-[#F4F9FD] p-1.5 rounded-2xl mb-6 border border-[#D7EBFB]">
          {(['patient', 'guardian', 'doctor'] as UserRole[]).map(r => (
            <button
              key={r}
              type="button"
              onClick={() => setRole(r)}
              className={`py-2 text-xs font-black rounded-xl capitalize transition-all ${
                role === r
                  ? 'bg-gradient-to-r from-[#1976D2] to-[#26A69A] text-white shadow-xs'
                  : 'text-[#546E7A] hover:text-[#26364A]'
              }`}
            >
              {r}
            </button>
          ))}
        </div>

        {error && (
          <div className="mb-4 flex items-center gap-2 p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl font-medium">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            label="Email Address"
            type="email"
            required
            icon={<Mail className="w-4 h-4" />}
            placeholder="you@example.com"
            value={email}
            onChange={e => setEmail(e.target.value)}
          />

          <Input
            label="Password"
            type="password"
            required
            icon={<Lock className="w-4 h-4" />}
            placeholder="••••••••"
            value={password}
            onChange={e => setPassword(e.target.value)}
          />

          <div className="flex items-center justify-between text-xs pt-1">
            <label className="flex items-center gap-2 cursor-pointer text-midnight-600">
              <input type="checkbox" className="rounded text-teal-600 focus:ring-teal-500" />
              Remember me
            </label>
            <Link to="/forgot-password" className="font-semibold text-ocean-700 hover:underline">
              Forgot password?
            </Link>
          </div>

          <Button type="submit" variant="primary" className="w-full mt-2" isLoading={isLoading}>
            Sign In to {role.toUpperCase()}
          </Button>
        </form>

        {/* Quick Credentials & 1-Click Access */}
        <div className="mt-6 pt-5 border-t border-[#D7EBFB] text-center">
          <p className="text-[11px] font-bold text-[#546E7A] mb-2 uppercase tracking-wider">
            🔐 Dedicated Accounts & Credentials
          </p>
          <div className="space-y-2 text-left">
            <div
              onClick={() => handleDemoFill('patient')}
              className="p-2.5 rounded-2xl bg-[#E0F2F1]/60 border border-[#B2DFDB] hover:border-[#26A69A] cursor-pointer transition-all flex items-center justify-between"
            >
              <div>
                <span className="text-xs font-black text-[#00796B] flex items-center gap-1">
                  👤 Patient Account
                </span>
                <span className="text-[11px] text-[#26364A] font-mono block">User ID: patient@medimate.ai</span>
                <span className="text-[10px] text-[#546E7A] font-mono">Password: Patient@123</span>
              </div>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); handleQuickLogin('patient'); }}
                className="px-2.5 py-1 text-[11px] font-bold rounded-xl bg-[#26A69A] hover:bg-[#00897B] text-white shadow-2xs"
              >
                Sign In ➜
              </button>
            </div>

            <div
              onClick={() => handleDemoFill('doctor')}
              className="p-2.5 rounded-2xl bg-[#EDF6FD] border border-[#B4DAF7] hover:border-[#1976D2] cursor-pointer transition-all flex items-center justify-between"
            >
              <div>
                <span className="text-xs font-black text-[#0D47A1] flex items-center gap-1">
                  🩺 Doctor Account
                </span>
                <span className="text-[11px] text-[#26364A] font-mono block">User ID: dr.sharma@medimate.ai</span>
                <span className="text-[10px] text-[#546E7A] font-mono">Password: Doctor@123</span>
              </div>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); handleQuickLogin('doctor'); }}
                className="px-2.5 py-1 text-[11px] font-bold rounded-xl bg-[#1976D2] hover:bg-[#1565C0] text-white shadow-2xs"
              >
                Sign In ➜
              </button>
            </div>

            <div
              onClick={() => handleDemoFill('guardian')}
              className="p-2.5 rounded-2xl bg-[#F4F9FD] border border-[#D7EBFB] hover:border-[#1E2B3B] cursor-pointer transition-all flex items-center justify-between"
            >
              <div>
                <span className="text-xs font-black text-[#1E2B3B] flex items-center gap-1">
                  🛡️ Guardian Account
                </span>
                <span className="text-[11px] text-[#26364A] font-mono block">User ID: guardian@medimate.ai</span>
                <span className="text-[10px] text-[#546E7A] font-mono">Password: Guardian@123</span>
              </div>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); handleQuickLogin('guardian'); }}
                className="px-2.5 py-1 text-[11px] font-bold rounded-xl bg-[#1E2B3B] hover:bg-black text-white shadow-2xs"
              >
                Sign In ➜
              </button>
            </div>
          </div>
        </div>

        <div className="mt-6 text-center text-xs text-midnight-600">
          Don't have an account?{' '}
          <Link to={`/register?role=${role}`} className="font-bold text-teal-600 hover:underline">
            Register here
          </Link>
        </div>
      </div>
    </div>
  );
};

