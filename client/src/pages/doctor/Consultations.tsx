import React, { useState, useEffect } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { Stethoscope, Pill, Plus, Trash2, Check, FileText, Calendar, Clock, Video } from 'lucide-react';
import { api } from '../../services/api';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Badge } from '../../components/ui/Badge';

interface PrescribedMed {
  name: string;
  dosage: string;
  frequency: string;
  duration: string;
  instructions: string;
}

export const DoctorConsultationsPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const initialApptId = searchParams.get('appointmentId') || '';
  const initialPatientId = searchParams.get('patientId') || '';

  const [appointments, setAppointments] = useState<any[]>([]);
  const [selectedApptId, setSelectedApptId] = useState(initialApptId);
  const [selectedPatientId, setSelectedPatientId] = useState(initialPatientId);

  // Clinical Consultation inputs
  const [notes, setNotes] = useState('');
  const [diagnosis, setDiagnosis] = useState('');
  const [assessment, setAssessment] = useState('');
  const [followUpDate, setFollowUpDate] = useState('');
  const [followUpInstructions, setFollowUpInstructions] = useState('');

  // Prescription items
  const [medications, setMedications] = useState<PrescribedMed[]>([
    { name: '', dosage: '', frequency: 'Twice daily', duration: '5 days', instructions: 'After meals' },
  ]);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    api.getAppointments().then(res => {
      if (res.success && res.data) {
        setAppointments(res.data);
        if (res.data.length > 0) {
          const byAppt = initialApptId ? res.data.find((a: any) => a.id === initialApptId) : null;
          const byPatient = !byAppt && initialPatientId ? res.data.find((a: any) => a.patientId === initialPatientId) : null;
          const chosen = byAppt || byPatient || res.data[0];
          setSelectedApptId(chosen.id);
          setSelectedPatientId(chosen.patientId);
        }
      }
    });
  }, [initialApptId, initialPatientId]);

  const handleSelectAppt = (appt: any) => {
    setSelectedApptId(appt.id);
    setSelectedPatientId(appt.patientId);
    setSuccessMessage('');
  };

  const handleAddMedicationRow = () => {
    setMedications(prev => [
      ...prev,
      { name: '', dosage: '', frequency: 'Once daily', duration: '7 days', instructions: 'With water' },
    ]);
  };

  const handleRemoveMedicationRow = (index: number) => {
    setMedications(prev => prev.filter((_, i) => i !== index));
  };

  const handleMedChange = (index: number, field: keyof PrescribedMed, val: string) => {
    setMedications(prev => {
      const copy = [...prev];
      copy[index][field] = val;
      return copy;
    });
  };

  const handleSaveConsultation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedApptId || !selectedPatientId) return;

    setIsSubmitting(true);
    setSuccessMessage('');

    try {
      const validMeds = medications.filter(m => m.name.trim().length > 0);
      await api.createConsultation({
        appointmentId: selectedApptId,
        patientId: selectedPatientId,
        notes,
        diagnosis,
        assessment,
        followUpDate: followUpDate || undefined,
        followUpInstructions,
        medications: validMeds,
      });

      setSuccessMessage('Consultation notes & digital prescription recorded successfully!');
      setTimeout(() => {
        navigate('/doctor/dashboard');
      }, 1500);
    } catch (err: any) {
      alert(err.message || 'Failed to save consultation');
    } finally {
      setIsSubmitting(false);
    }
  };

  const selectedAppt = appointments.find(a => a.id === selectedApptId);

  return (
    <div className="space-y-6 max-w-5xl mx-auto animate-fade-in">
      <div>
        <h1 className="text-2xl font-bold text-midnight-950">Clinical Consultation Room</h1>
        <p className="text-xs text-midnight-500">
          Conduct clinical consultations, document diagnoses, and issue professional digital prescriptions.
        </p>
      </div>

      {successMessage && (
        <div className="flex items-center gap-2 p-4 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold rounded-2xl shadow-sm">
          <Check className="w-5 h-5 text-emerald-600" />
          {successMessage}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Appointments Selection List */}
        <div className="space-y-3">
          <h3 className="text-sm font-bold text-midnight-900">Select Consultation</h3>
          {appointments.length === 0 ? (
            <Card className="text-center py-8 text-xs text-midnight-500">
              No appointments to conduct.
            </Card>
          ) : (
            appointments.map(appt => (
              <div
                key={appt.id}
                onClick={() => handleSelectAppt(appt)}
                className={`p-3.5 rounded-2xl border cursor-pointer transition-all ${
                  selectedApptId === appt.id
                    ? 'border-teal-500 bg-teal-50/50 shadow-sm'
                    : 'border-midnight-100 bg-white hover:border-midnight-200'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sm text-midnight-950">{appt.patientName || 'Patient'}</span>
                  <Badge variant={appt.status === 'completed' ? 'neutral' : 'info'}>
                    {appt.status}
                  </Badge>
                </div>
                <div className="text-xs text-midnight-500 mt-1 flex items-center gap-2">
                  <Clock className="w-3.5 h-3.5 text-teal-600" /> {appt.date} at {appt.timeSlot}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Clinical Form */}
        <div className="lg:col-span-2 space-y-6">
          {selectedAppt ? (
            <form onSubmit={handleSaveConsultation} className="space-y-6">
              {/* Active patient banner */}
              <Card className="bg-midnight-900 text-white p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-[10px] text-teal-300 font-bold uppercase tracking-wider">Active Patient</span>
                    <h3 className="text-base font-bold">{selectedAppt.patientName}</h3>
                    <div className="text-xs text-midnight-200 mt-0.5">
                      {selectedAppt.date} at {selectedAppt.timeSlot} • {selectedAppt.consultationType}
                    </div>
                  </div>
                  {selectedAppt.consultationType === 'online' && (
                    <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-purple-600/80 text-white text-xs font-semibold">
                      <Video className="w-4 h-4" /> Telemedicine Call
                    </div>
                  )}
                </div>
                {selectedAppt.symptoms && (
                  <div className="mt-3 pt-2.5 border-t border-midnight-800 text-xs text-midnight-300">
                    <span className="text-white font-semibold">Patient Reported: </span>
                    "{selectedAppt.symptoms}"
                  </div>
                )}
              </Card>

              {/* Clinical Notes & Diagnosis */}
              <Card className="space-y-4">
                <h4 className="text-sm font-bold text-midnight-950 flex items-center gap-2">
                  <Stethoscope className="w-4 h-4 text-teal-600" /> Clinical Assessment & Notes
                </h4>

                <Input
                  label="Provisional Diagnosis"
                  placeholder="e.g. Essential Hypertension (Stage 1), Mild Bronchitis"
                  value={diagnosis}
                  onChange={e => setDiagnosis(e.target.value)}
                />

                <div>
                  <label className="block text-sm font-semibold text-midnight-900 mb-1">
                    Physician Clinical Notes
                  </label>
                  <textarea
                    rows={3}
                    placeholder="Document clinical exam findings, BP, heart sounds, patient response..."
                    value={notes}
                    onChange={e => setNotes(e.target.value)}
                    className="w-full rounded-xl border border-midnight-200 p-3 text-xs text-midnight-950 focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                </div>
              </Card>

              {/* Digital Prescription Builder */}
              <Card className="space-y-4">
                <div className="flex items-center justify-between pb-2 border-b border-midnight-100">
                  <h4 className="text-sm font-bold text-midnight-950 flex items-center gap-2">
                    <Pill className="w-4 h-4 text-purple-600" /> Digital Prescription (Rx)
                  </h4>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleAddMedicationRow}
                    icon={<Plus className="w-3.5 h-3.5" />}
                  >
                    Add Drug
                  </Button>
                </div>

                <div className="space-y-3">
                  {medications.map((med, idx) => (
                    <div key={idx} className="p-3 rounded-2xl bg-midnight-50/70 border border-midnight-100 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-midnight-700">Medicine #{idx + 1}</span>
                        {medications.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveMedicationRow(idx)}
                            className="text-red-500 hover:text-red-700 p-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        <input
                          type="text"
                          placeholder="Drug name (e.g. Metformin)"
                          value={med.name}
                          onChange={e => handleMedChange(idx, 'name', e.target.value)}
                          className="col-span-2 rounded-xl border border-midnight-200 p-2 text-xs text-midnight-950 bg-white focus:outline-none"
                        />
                        <input
                          type="text"
                          placeholder="Dosage (500mg)"
                          value={med.dosage}
                          onChange={e => handleMedChange(idx, 'dosage', e.target.value)}
                          className="rounded-xl border border-midnight-200 p-2 text-xs text-midnight-950 bg-white focus:outline-none"
                        />
                        <input
                          type="text"
                          placeholder="Frequency (Twice daily)"
                          value={med.frequency}
                          onChange={e => handleMedChange(idx, 'frequency', e.target.value)}
                          className="rounded-xl border border-midnight-200 p-2 text-xs text-midnight-950 bg-white focus:outline-none"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          placeholder="Duration (e.g. 10 days)"
                          value={med.duration}
                          onChange={e => handleMedChange(idx, 'duration', e.target.value)}
                          className="rounded-xl border border-midnight-200 p-2 text-xs text-midnight-950 bg-white focus:outline-none"
                        />
                        <input
                          type="text"
                          placeholder="Instructions (e.g. After meals)"
                          value={med.instructions}
                          onChange={e => handleMedChange(idx, 'instructions', e.target.value)}
                          className="rounded-xl border border-midnight-200 p-2 text-xs text-midnight-950 bg-white focus:outline-none"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </Card>

              {/* Follow-up & Discharge Instructions */}
              <Card className="space-y-4">
                <h4 className="text-sm font-bold text-midnight-950 flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-ocean-600" /> Follow-Up Guidance
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Input
                    label="Recommended Follow-Up Date"
                    type="date"
                    value={followUpDate}
                    onChange={e => setFollowUpDate(e.target.value)}
                  />
                  <Input
                    label="Patient Follow-Up Instructions"
                    placeholder="e.g. Repeat fasting blood sugar in 10 days"
                    value={followUpInstructions}
                    onChange={e => setFollowUpInstructions(e.target.value)}
                  />
                </div>
              </Card>

              <div className="flex justify-end gap-3">
                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  isLoading={isSubmitting}
                  icon={<Check className="w-5 h-5" />}
                >
                  Complete & Issue Digital Prescription
                </Button>
              </div>
            </form>
          ) : (
            <Card className="text-center py-12 text-xs text-midnight-500">
              Select an appointment from the list to begin the consultation.
            </Card>
          )}
        </div>
      </div>
    </div>
  );
};

