import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Mail, ArrowLeft, CheckCircle2 } from 'lucide-react';
import { api } from '../../services/api';
import { Logo } from '../../components/Logo';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';

export const ForgotPassword: React.FC = () => {
  const [email, setEmail] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    try {
      await api.forgotPassword(email);
      setSubmitted(true);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-transparent flex flex-col justify-center items-center p-4 relative">
      <div className="w-full max-w-md bg-white rounded-3xl border border-midnight-100 shadow-xl p-8">
        <Link
          to="/login"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-midnight-500 hover:text-midnight-900 mb-6 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Login
        </Link>

        <div className="text-center mb-6">
          <Logo size="md" className="justify-center" />
          <h2 className="mt-4 text-2xl font-bold text-midnight-950">Password Recovery</h2>
          <p className="text-xs text-midnight-500 mt-1">
            Enter your registered email address to receive reset instructions
          </p>
        </div>

        {submitted ? (
          <div className="p-6 text-center space-y-4 bg-teal-50/60 rounded-2xl border border-teal-200">
            <CheckCircle2 className="w-12 h-12 text-teal-600 mx-auto" />
            <h4 className="text-sm font-bold text-teal-950">Instructions Sent</h4>
            <p className="text-xs text-teal-800">
              If an account is associated with <span className="font-semibold">{email}</span>, you will receive password reset instructions.
            </p>
            <Link to="/login">
              <Button variant="primary" className="w-full mt-2">
                Return to Login
              </Button>
            </Link>
          </div>
        ) : (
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
            <Button type="submit" variant="primary" className="w-full" isLoading={isLoading}>
              Send Recovery Link
            </Button>
          </form>
        )}
      </div>
    </div>
  );
};

