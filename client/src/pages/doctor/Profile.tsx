import React, { useState, useEffect } from 'react';
import { Stethoscope, Award, Building, Phone, Mail, MapPin, DollarSign, Video, Save, Check, ShieldCheck, User } from 'lucide-react';
import { api } from '../../services/api';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Badge } from '../../components/ui/Badge';

export const DoctorProfilePage: React.FC = () => {
  const [profile, setProfile] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');

  // Form states
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [specialization, setSpecialization] = useState('Cardiologist');
  const [licenseNumber, setLicenseNumber] = useState('');
  const [clinicName, setClinicName] = useState('');
  const [clinicAddress, setClinicAddress] = useState('');
  const [bio, setBio] = useState('');
  const [experience, setExperience] = useState<number>(14);
  const [consultationFee, setConsultationFee] = useState<number>(800);
  const [availableForOnline, setAvailableForOnline] = useState(true);

  const loadProfile = async () => {
    setIsLoading(true);
    try {
      const res = await api.getDoctorProfile();
      if (res.success && res.data) {
        const d = res.data;
        setProfile(d);
        setFullName(d.fullName || '');
        setEmail(d.email || '');
        setPhone(d.phone || '');
        setSpecialization(d.specialization || 'Cardiologist');
        setLicenseNumber(d.licenseNumber || 'KA-MED-44219');
        setClinicName(d.clinicName || 'HeartCare Specialty Clinic');
        setClinicAddress(d.clinicAddress || 'Indiranagar, Bengaluru, Karnataka');
        setBio(d.bio || '');
        setExperience(d.experience || 14);
        setConsultationFee(d.consultationFee || 800);
        setAvailableForOnline(Boolean(d.availableForOnline));
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadProfile();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setSuccessMsg('');

    try {
      await api.updateDoctorProfile({
        specialization,
        licenseNumber,
        clinicName,
        clinicAddress,
        bio,
        experience: Number(experience),
        consultationFee: Number(consultationFee),
        availableForOnline,
      });

      setSuccessMsg('Doctor clinical profile updated successfully!');
      setTimeout(() => setSuccessMsg(''), 4000);
      loadProfile();
    } catch (err: any) {
      alert(err.message || 'Failed to update profile');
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
            <ShieldCheck className="w-3.5 h-3.5 text-[#26A69A]" /> Verified Clinical Practitioner
          </div>
          <h1 className="text-2xl font-black text-[#26364A] font-display">Doctor Clinical Profile</h1>
          <p className="text-xs text-[#546E7A] font-medium">
            Manage your medical credentials, specialty designations, clinic details, and consultation charges.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Badge variant="success">Active Status: Verified</Badge>
        </div>
      </div>

      {successMsg && (
        <div className="flex items-center gap-2 p-4 bg-[#E8F5E9] border border-[#C8E6C9] text-[#2E7D32] text-xs font-bold rounded-2xl shadow-xs">
          <Check className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Clinical Credentials Card */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card className="md:col-span-1 p-6 flex flex-col items-center text-center justify-between border-[#D7EBFB] shadow-2xs">
          <div className="w-full flex flex-col items-center">
            <div className="w-24 h-24 rounded-3xl bg-gradient-to-br from-[#1976D2] to-[#26A69A] flex items-center justify-center text-white text-3xl font-black shadow-md border-4 border-white mb-4">
              <Stethoscope className="w-12 h-12" />
            </div>
            <h3 className="text-lg font-black text-[#26364A]">{fullName || 'Dr. Ananya Sharma'}</h3>
            <p className="text-xs font-bold text-[#1976D2]">{specialization}</p>
            <p className="text-[11px] text-[#546E7A] mt-1">{clinicName}</p>

            <div className="w-full mt-5 pt-4 border-t border-[#EDF6FD] space-y-2 text-left text-xs text-[#546E7A]">
              <div className="flex items-center gap-2">
                <Award className="w-3.5 h-3.5 text-[#26A69A] shrink-0" />
                <span className="font-semibold">Reg No:</span> {licenseNumber}
              </div>
              <div className="flex items-center gap-2">
                <Mail className="w-3.5 h-3.5 text-[#1976D2] shrink-0" />
                <span className="font-semibold">Email:</span> {email}
              </div>
              <div className="flex items-center gap-2">
                <Phone className="w-3.5 h-3.5 text-[#2E7D32] shrink-0" />
                <span className="font-semibold">Phone:</span> {phone}
              </div>
            </div>
          </div>

          <div className="w-full mt-6 pt-4 border-t border-[#EDF6FD] bg-[#F4F9FD] p-3 rounded-2xl text-center">
            <span className="text-[11px] font-bold text-[#546E7A] block">Standard Consultation Fee</span>
            <span className="text-xl font-black text-[#1976D2]">₹{consultationFee}</span>
          </div>
        </Card>

        {/* Profile Edit Form */}
        <Card className="md:col-span-2 p-6 border-[#D7EBFB] shadow-2xs">
          <h3 className="text-base font-black text-[#26364A] mb-4 pb-2 border-b border-[#EDF6FD] flex items-center gap-2 font-display">
            <Award className="w-5 h-5 text-[#26A69A]" /> Professional Practice Details
          </h3>

          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-[#26364A] mb-1">Medical Specialization</label>
                <input
                  type="text"
                  required
                  value={specialization}
                  onChange={e => setSpecialization(e.target.value)}
                  placeholder="e.g. Cardiologist, Neurologist, General Physician"
                  className="w-full rounded-xl border border-[#D7EBFB] px-3.5 py-2.5 text-xs text-[#26364A] font-semibold focus:outline-none focus:ring-2 focus:ring-[#26A69A]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#26364A] mb-1">Medical License / Council Reg No.</label>
                <input
                  type="text"
                  required
                  value={licenseNumber}
                  onChange={e => setLicenseNumber(e.target.value)}
                  placeholder="e.g. KA-MED-44219"
                  className="w-full rounded-xl border border-[#D7EBFB] px-3.5 py-2.5 text-xs text-[#26364A] font-semibold focus:outline-none focus:ring-2 focus:ring-[#26A69A]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#26364A] mb-1">Years of Clinical Experience</label>
                <input
                  type="number"
                  min="1"
                  max="60"
                  value={experience}
                  onChange={e => setExperience(Number(e.target.value))}
                  className="w-full rounded-xl border border-[#D7EBFB] px-3.5 py-2.5 text-xs text-[#26364A] font-semibold focus:outline-none focus:ring-2 focus:ring-[#26A69A]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#26364A] mb-1">Consultation Fee (INR ₹)</label>
                <input
                  type="number"
                  min="0"
                  step="50"
                  value={consultationFee}
                  onChange={e => setConsultationFee(Number(e.target.value))}
                  className="w-full rounded-xl border border-[#D7EBFB] px-3.5 py-2.5 text-xs text-[#26364A] font-semibold focus:outline-none focus:ring-2 focus:ring-[#26A69A]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#26364A] mb-1">Hospital / Clinic Name</label>
              <input
                type="text"
                value={clinicName}
                onChange={e => setClinicName(e.target.value)}
                placeholder="e.g. HeartCare Specialty Clinic & Research"
                className="w-full rounded-xl border border-[#D7EBFB] px-3.5 py-2.5 text-xs text-[#26364A] font-semibold focus:outline-none focus:ring-2 focus:ring-[#26A69A]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#26364A] mb-1">Clinic Address & Location</label>
              <input
                type="text"
                value={clinicAddress}
                onChange={e => setClinicAddress(e.target.value)}
                placeholder="e.g. 100 Feet Road, Indiranagar, Bengaluru, Karnataka 560038"
                className="w-full rounded-xl border border-[#D7EBFB] px-3.5 py-2.5 text-xs text-[#26364A] font-semibold focus:outline-none focus:ring-2 focus:ring-[#26A69A]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#26364A] mb-1">Physician Clinical Bio & Expertise</label>
              <textarea
                rows={3}
                value={bio}
                onChange={e => setBio(e.target.value)}
                placeholder="Provide a brief clinical biography for patient guidance..."
                className="w-full rounded-xl border border-[#D7EBFB] p-3 text-xs text-[#26364A] focus:outline-none focus:ring-2 focus:ring-[#26A69A]"
              />
            </div>

            {/* Online Video Telehealth Availability */}
            <div className="flex items-center justify-between p-3.5 rounded-2xl bg-[#F4F9FD] border border-[#D7EBFB]">
              <div className="flex items-center gap-2.5">
                <Video className="w-5 h-5 text-[#1976D2]" />
                <div>
                  <div className="text-xs font-black text-[#26364A]">Online Telehealth Availability</div>
                  <div className="text-[11px] text-[#546E7A]">Accept video/audio consultations from remote patients</div>
                </div>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={availableForOnline}
                  onChange={e => setAvailableForOnline(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#26A69A]"></div>
              </label>
            </div>

            <div className="flex justify-end pt-3">
              <Button type="submit" variant="primary" isLoading={isSaving} icon={<Save className="w-4 h-4" />}>
                Save Profile Changes
              </Button>
            </div>
          </form>
        </Card>
      </div>
    </div>
  );
};

