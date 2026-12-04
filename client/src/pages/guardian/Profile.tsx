import React, { useState, useEffect } from 'react';
import { ShieldCheck, User, Mail, Phone, Heart, Users, Save, Check, AlertCircle } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { api } from '../../services/api';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';

export const GuardianProfilePage: React.FC = () => {
  const { user, refreshUserData } = useAuth();
  const [patients, setPatients] = useState<any[]>([]);
  const [phone, setPhone] = useState(user?.phone || '+91 98451 88990');
  const [relationshipType, setRelationshipType] = useState('Primary Family Caretaker');
  const [emergencyPhone, setEmergencyPhone] = useState('+91 98451 88990');
  const [isSaving, setIsSaving] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    api.getMyPatients().then(res => {
      if (res.success && res.data) setPatients(res.data);
    });
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setSuccessMsg('');
    setErrorMsg('');
    try {
      await api.updateAccount({ phone: phone.trim() });
      await refreshUserData();
      setSuccessMsg('Guardian profile updated successfully!');
      setTimeout(() => setSuccessMsg(''), 3000);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to save guardian profile');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto animate-fade-in text-[#26364A]">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-3xl border border-[#D7EBFB] shadow-[0_4px_20px_rgba(25,118,210,0.05)]">
        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E0F2F1] text-[#00796B] border border-[#B2DFDB] text-xs font-bold mb-2">
            <ShieldCheck className="w-3.5 h-3.5 text-[#26A69A]" /> Authorized Caregiver Profile
          </div>
          <h1 className="text-2xl font-black text-[#26364A] font-display">Guardian Caregiver Profile</h1>
          <p className="text-xs text-[#546E7A] font-medium">
            Manage your caregiver credentials, contact numbers, and connected family health permissions.
          </p>
        </div>

        <Badge variant="success">Active Status: Authorized</Badge>
      </div>

      {successMsg && (
        <div className="flex items-center gap-2 p-4 bg-[#E8F5E9] border border-[#C8E6C9] text-[#2E7D32] text-xs font-bold rounded-2xl shadow-xs">
          <Check className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="flex items-center gap-2 p-4 bg-red-50 border border-red-200 text-red-700 text-xs font-bold rounded-2xl shadow-xs">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Left Guardian Info Card */}
        <Card className="md:col-span-1 p-6 flex flex-col items-center text-center justify-between border-[#D7EBFB] shadow-2xs">
          <div className="w-full flex flex-col items-center">
            <div className="w-24 h-24 rounded-3xl bg-gradient-to-br from-[#1E2B3B] to-[#1976D2] flex items-center justify-center text-white text-3xl font-black shadow-md border-4 border-white mb-4">
              <ShieldCheck className="w-12 h-12 text-[#80CBC4]" />
            </div>
            <h3 className="text-lg font-black text-[#26364A]">{user?.fullName || 'Rajesh Rao (Caretaker)'}</h3>
            <p className="text-xs font-bold text-[#26A69A]">Care Coordinator</p>
            <p className="text-[11px] text-[#546E7A] mt-1">{relationshipType}</p>

            <div className="w-full mt-5 pt-4 border-t border-[#EDF6FD] space-y-2 text-left text-xs text-[#546E7A]">
              <div className="flex items-center gap-2">
                <Mail className="w-3.5 h-3.5 text-[#1976D2] shrink-0" />
                <span className="font-semibold">Email:</span> {user?.email || 'guardian@medimate.ai'}
              </div>
              <div className="flex items-center gap-2">
                <Phone className="w-3.5 h-3.5 text-[#2E7D32] shrink-0" />
                <span className="font-semibold">Phone:</span> {phone}
              </div>
              <div className="flex items-center gap-2">
                <Users className="w-3.5 h-3.5 text-[#1976D2] shrink-0" />
                <span className="font-semibold">Wards:</span> {patients.length} Connected
              </div>
            </div>
          </div>

          <div className="w-full mt-6 pt-4 border-t border-[#EDF6FD] bg-[#F4F9FD] p-3 rounded-2xl text-center">
            <span className="text-[11px] font-bold text-[#546E7A] block">Emergency Care Protocol</span>
            <span className="text-xs font-bold text-[#0D47A1]">Instant SMS & Voice Alert Enabled</span>
          </div>
        </Card>

        {/* Profile Edit Details Form */}
        <Card className="md:col-span-2 p-6 border-[#D7EBFB] shadow-2xs">
          <h3 className="text-base font-black text-[#26364A] mb-4 pb-2 border-b border-[#EDF6FD] flex items-center gap-2 font-display">
            <User className="w-5 h-5 text-[#26A69A]" /> Caregiver Contact & Oversight Preferences
          </h3>

          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-[#26364A] mb-1">Full Legal Name</label>
                <input
                  type="text"
                  disabled
                  value={user?.fullName || 'Rajesh Rao (Caretaker)'}
                  className="w-full rounded-xl border border-[#D7EBFB] bg-[#F4F9FD] px-3.5 py-2.5 text-xs text-[#546E7A] font-semibold cursor-not-allowed"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#26364A] mb-1">Registered Guardian Email</label>
                <input
                  type="email"
                  disabled
                  value={user?.email || 'guardian@medimate.ai'}
                  className="w-full rounded-xl border border-[#D7EBFB] bg-[#F4F9FD] px-3.5 py-2.5 text-xs text-[#546E7A] font-semibold cursor-not-allowed"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#26364A] mb-1">Caregiver Phone Number</label>
                <input
                  type="text"
                  required
                  value={phone}
                  onChange={e => setPhone(e.target.value)}
                  placeholder="+91 98451 88990"
                  className="w-full rounded-xl border border-[#D7EBFB] px-3.5 py-2.5 text-xs text-[#26364A] font-semibold focus:outline-none focus:ring-2 focus:ring-[#26A69A]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#26364A] mb-1">24/7 Emergency Backup Phone</label>
                <input
                  type="text"
                  required
                  value={emergencyPhone}
                  onChange={e => setEmergencyPhone(e.target.value)}
                  placeholder="+91 98451 88990"
                  className="w-full rounded-xl border border-[#D7EBFB] px-3.5 py-2.5 text-xs text-[#26364A] font-semibold focus:outline-none focus:ring-2 focus:ring-[#26A69A]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#26364A] mb-1">Relationship Role Title</label>
              <input
                type="text"
                value={relationshipType}
                onChange={e => setRelationshipType(e.target.value)}
                placeholder="e.g. Son, Daughter, Legal Healthcare Proxy, Primary Family Caretaker"
                className="w-full rounded-xl border border-[#D7EBFB] px-3.5 py-2.5 text-xs text-[#26364A] font-semibold focus:outline-none focus:ring-2 focus:ring-[#26A69A]"
              />
            </div>

            {/* Connected Wards Summary */}
            <div className="p-4 rounded-2xl bg-[#F4F9FD] border border-[#D7EBFB] space-y-2">
              <span className="text-xs font-bold text-[#0D47A1] block">Connected Family Members Under Care:</span>
              {patients.length === 0 ? (
                <p className="text-xs text-[#546E7A]">No family members connected yet. You can send a request from the dashboard.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {patients.map(p => (
                    <div key={p.patientUserId} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-[#D7EBFB] text-xs font-bold text-[#26364A] shadow-2xs">
                      <Heart className="w-3.5 h-3.5 text-rose-500" />
                      {p.patientName} ({p.relationshipType})
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end pt-3">
              <Button type="submit" variant="primary" isLoading={isSaving} icon={<Save className="w-4 h-4" />}>
                Save Caregiver Profile
              </Button>
            </div>
          </form>
        </Card>
      </div>
    </div>
  );
};

