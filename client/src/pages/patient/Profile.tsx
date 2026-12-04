import React, { useState, useEffect } from 'react';
import { User, UserCircle, Phone, Mail, MapPin, AlertCircle, Heart, Shield, Save, Check } from 'lucide-react';
import { api } from '../../services/api';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';

export const PatientProfilePage: React.FC = () => {
  const [profile, setProfile] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Form states
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [dob, setDob] = useState('');
  const [gender, setGender] = useState('female');
  const [bloodGroup, setBloodGroup] = useState('B+');
  const [language, setLanguage] = useState('en');
  const [country, setCountry] = useState('India');
  const [state, setState] = useState('Karnataka');
  const [city, setCity] = useState('Bengaluru');
  const [address, setAddress] = useState('');

  // Medical fields
  const [allergiesText, setAllergiesText] = useState('');
  const [chronicText, setChronicText] = useState('');
  const [currentMedsText, setCurrentMedsText] = useState('');
  const [surgeriesText, setSurgeriesText] = useState('');
  const [hospitalizationsText, setHospitalizationsText] = useState('');
  const [familyHistoryText, setFamilyHistoryText] = useState('');
  const [specialNeeds, setSpecialNeeds] = useState('');
  const [emergencyName, setEmergencyName] = useState('');
  const [emergencyPhone, setEmergencyPhone] = useState('');
  const [emergencyRelation, setEmergencyRelation] = useState('');

  useEffect(() => {
    api.getPatientProfile()
      .then(res => {
        if (res.success && res.data) {
          const d = res.data;
          setProfile(d);
          setFullName(d.fullName || '');
          setPhone(d.phone || '');
          setEmail(d.email || '');
          setDob(d.dateOfBirth || '');
          setGender(d.gender || 'other');
          setBloodGroup(d.bloodGroup || '');
          setLanguage(d.preferredLanguage || 'en');
          setCountry(d.country || 'India');
          setState(d.state || 'Karnataka');
          setCity(d.city || 'Bengaluru');
          setAddress(d.address || '');

          setAllergiesText((d.allergies || []).join(', '));
          setChronicText((d.chronicConditions || []).join(', '));
          setCurrentMedsText((d.currentMedications || []).join(', '));
          setSurgeriesText((d.previousSurgeries || []).join(', '));
          setHospitalizationsText((d.previousHospitalizations || []).join(', '));
          setFamilyHistoryText((d.familyMedicalHistory || []).join(', '));
          setSpecialNeeds(d.specialNeeds || '');
          setEmergencyName(d.emergencyContactName || '');
          setEmergencyPhone(d.emergencyContactPhone || '');
          setEmergencyRelation(d.emergencyContactRelation || '');
        }
      })
      .finally(() => setIsLoading(false));
  }, []);

  const calculateAge = (birthDateString: string) => {
    if (!birthDateString) return null;
    const today = new Date();
    const birthDate = new Date(birthDateString);
    let age = today.getFullYear() - birthDate.getFullYear();
    const m = today.getMonth() - birthDate.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) {
      age--;
    }
    return age;
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setSuccessMsg('');
    setErrorMsg('');

    try {
      await api.updatePatientProfile({
        fullName,
        phone,
        dateOfBirth: dob,
        gender,
        bloodGroup,
        preferredLanguage: language,
        country,
        state,
        city,
        address,
        allergies: allergiesText.split(',').map(s => s.trim()).filter(Boolean),
        chronicConditions: chronicText.split(',').map(s => s.trim()).filter(Boolean),
        currentMedications: currentMedsText.split(',').map(s => s.trim()).filter(Boolean),
        previousSurgeries: surgeriesText.split(',').map(s => s.trim()).filter(Boolean),
        previousHospitalizations: hospitalizationsText.split(',').map(s => s.trim()).filter(Boolean),
        familyMedicalHistory: familyHistoryText.split(',').map(s => s.trim()).filter(Boolean),
        specialNeeds,
        emergencyContactName: emergencyName,
        emergencyContactPhone: emergencyPhone,
        emergencyContactRelation: emergencyRelation,
      });
      setSuccessMsg('Patient profile updated and securely saved.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to update patient profile.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto animate-fade-in text-[#26364A]">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-3xl border border-[#D7EBFB] shadow-[0_4px_20px_rgba(25,118,210,0.05)]">
        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E0F2F1] text-[#00796B] border border-[#B2DFDB] text-xs font-bold mb-2">
            <UserCircle className="w-3.5 h-3.5 text-[#26A69A]" /> Verified EHR Clinical Profile
          </div>
          <h1 className="text-2xl font-black text-[#26364A] font-display">Patient Medical Profile</h1>
          <p className="text-xs text-[#546E7A] font-medium">
            Keep your health information accurate for specialist consultations and Sakhi AI companion assistance.
          </p>
        </div>
        {dob && (
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-2xl bg-[#EDF6FD] text-[#0D47A1] border border-[#D7EBFB] text-xs font-black shadow-2xs">
            Age: {calculateAge(dob)} years old
          </div>
        )}
      </div>

      {successMsg && (
        <div className="flex items-center gap-2 p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold rounded-2xl">
          <Check className="w-4 h-4 text-emerald-600" />
          {successMsg}
        </div>
      )}

      {errorMsg && (
        <div className="flex items-center gap-2 p-3.5 bg-red-50 border border-red-200 text-red-700 text-xs font-semibold rounded-2xl">
          <AlertCircle className="w-4 h-4 text-red-600" />
          {errorMsg}
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-6">
        {/* Personal Details Card */}
        <Card>
          <div className="flex items-center gap-2 mb-4 pb-2 border-b border-midnight-100">
            <User className="w-5 h-5 text-teal-600" />
            <h3 className="text-base font-bold text-midnight-950">Personal Information</h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Full Name"
              required
              value={fullName}
              onChange={e => setFullName(e.target.value)}
            />

            <Input
              label="Email Address"
              disabled
              value={email}
              helperText="Associated login identity"
            />

            <Input
              label="Phone Number"
              type="tel"
              value={phone}
              onChange={e => setPhone(e.target.value)}
            />

            <Input
              label="Date of Birth"
              type="date"
              value={dob}
              onChange={e => setDob(e.target.value)}
            />

            <div>
              <label className="block text-sm font-semibold text-midnight-900 mb-1.5">Gender</label>
              <select
                value={gender}
                onChange={e => setGender(e.target.value)}
                className="w-full rounded-xl border border-midnight-200 bg-white text-midnight-950 text-sm py-2.5 px-3 focus:outline-none focus:ring-2 focus:ring-teal-500"
              >
                <option value="male">Male</option>
                <option value="female">Female</option>
                <option value="other">Other</option>
                <option value="prefer_not_to_say">Prefer not to say</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-semibold text-midnight-900 mb-1.5">Blood Group</label>
              <select
                value={bloodGroup}
                onChange={e => setBloodGroup(e.target.value)}
                className="w-full rounded-xl border border-midnight-200 bg-white text-midnight-950 text-sm py-2.5 px-3 focus:outline-none focus:ring-2 focus:ring-teal-500"
              >
                <option value="">Select if known</option>
                <option value="A+">A+</option>
                <option value="A-">A-</option>
                <option value="B+">B+</option>
                <option value="B-">B-</option>
                <option value="AB+">AB+</option>
                <option value="AB-">AB-</option>
                <option value="O+">O+</option>
                <option value="O-">O-</option>
              </select>
            </div>

            <Input
              label="City"
              value={city}
              onChange={e => setCity(e.target.value)}
            />

            <Input
              label="State / Province"
              value={state}
              onChange={e => setState(e.target.value)}
            />
          </div>

          <div className="mt-4">
            <Input
              label="Residential Address"
              value={address}
              onChange={e => setAddress(e.target.value)}
            />
          </div>
        </Card>

        {/* Medical History Card */}
        <Card>
          <div className="flex items-center gap-2 mb-4 pb-2 border-b border-midnight-100">
            <Heart className="w-5 h-5 text-red-500" />
            <h3 className="text-base font-bold text-midnight-950">Medical History & Allergies</h3>
          </div>

          <div className="space-y-4">
            <Input
              label="Known Allergies (comma-separated)"
              placeholder="e.g. Penicillin, Peanuts, Sulfa drugs"
              value={allergiesText}
              onChange={e => setAllergiesText(e.target.value)}
              helperText="Critical for doctor prescriptions and dietary recommendations"
            />

            <Input
              label="Chronic Conditions (comma-separated)"
              placeholder="e.g. Hypertension, Type 2 Diabetes, Asthma"
              value={chronicText}
              onChange={e => setChronicText(e.target.value)}
            />

            <Input
              label="Current Regular Medications (comma-separated)"
              placeholder="e.g. Metformin 500mg, Amlodipine 5mg"
              value={currentMedsText}
              onChange={e => setCurrentMedsText(e.target.value)}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Previous Surgeries"
                placeholder="e.g. Appendectomy (2018)"
                value={surgeriesText}
                onChange={e => setSurgeriesText(e.target.value)}
              />

              <Input
                label="Family Medical History"
                placeholder="e.g. Maternal diabetes, Heart disease"
                value={familyHistoryText}
                onChange={e => setFamilyHistoryText(e.target.value)}
              />
            </div>

            <Input
              label="Special Healthcare Needs or Disabilities"
              placeholder="e.g. Wheelchair access required, Hearing assistance"
              value={specialNeeds}
              onChange={e => setSpecialNeeds(e.target.value)}
            />
          </div>
        </Card>

        {/* Emergency Contact Card */}
        <Card>
          <div className="flex items-center gap-2 mb-4 pb-2 border-b border-midnight-100">
            <Shield className="w-5 h-5 text-teal-600" />
            <h3 className="text-base font-bold text-midnight-950">Emergency Contact Details</h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Input
              label="Contact Full Name"
              placeholder="e.g. Ramesh Rao"
              value={emergencyName}
              onChange={e => setEmergencyName(e.target.value)}
            />

            <Input
              label="Relationship"
              placeholder="e.g. Son, Spouse, Daughter"
              value={emergencyRelation}
              onChange={e => setEmergencyRelation(e.target.value)}
            />

            <Input
              label="Emergency Phone"
              type="tel"
              placeholder="+91 99887 76655"
              value={emergencyPhone}
              onChange={e => setEmergencyPhone(e.target.value)}
            />
          </div>
        </Card>

        <div className="flex justify-end">
          <Button type="submit" variant="primary" size="lg" isLoading={isSaving} icon={<Save className="w-5 h-5" />}>
            Save Health Profile
          </Button>
        </div>
      </form>
    </div>
  );
};

