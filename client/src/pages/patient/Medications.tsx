import React, { useState, useEffect } from 'react';
import { Pill, Plus, Check, X, Clock, Calendar, AlertCircle, Trash2 } from 'lucide-react';
import { api } from '../../services/api';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { Badge } from '../../components/ui/Badge';

export const MedicationsPage: React.FC = () => {
  const [medications, setMedications] = useState<any[]>([]);
  const [todaySchedule, setTodaySchedule] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Add medication modal state
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [name, setName] = useState('');
  const [dosage, setDosage] = useState('');
  const [frequency, setFrequency] = useState('once_daily');
  const [timesStr, setTimesStr] = useState('09:00');
  const [startDate, setStartDate] = useState(new Date().toISOString().split('T')[0]);
  const [prescribedBy, setPrescribedBy] = useState('');
  const [instructions, setInstructions] = useState('');
  const [reminderEnabled, setReminderEnabled] = useState(true);
  const [addError, setAddError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const loadData = async () => {
    setIsLoading(true);
    try {
      const [medsRes, schedRes] = await Promise.allSettled([
        api.getMedications(),
        api.getTodaySchedule(),
      ]);
      if (medsRes.status === 'fulfilled' && medsRes.value.data) setMedications(medsRes.value.data);
      if (schedRes.status === 'fulfilled' && schedRes.value.data) setTodaySchedule(schedRes.value.data);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleMarkDose = async (medicationId: string, time: string, status: 'taken' | 'skipped') => {
    await api.recordMedicationEvent(medicationId, { status, scheduledTime: time });
    loadData();
  };

  const handleDeleteDose = async (medicationId: string, time: string) => {
    await api.recordMedicationEvent(medicationId, { status: 'skipped', scheduledTime: time });
    loadData();
  };

  const handleDeleteMedication = async (id: string, medName: string) => {
    if (window.confirm(`Are you sure you want to permanently remove "${medName}" from your active medications?`)) {
      try {
        await api.deleteMedication(id);
        loadData();
      } catch (err: any) {
        alert(err.message || 'Failed to delete medication');
      }
    }
  };

  const handleAddMedication = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !dosage) {
      setAddError('Medication name and prescribed dosage are required');
      return;
    }
    setAddError('');
    setIsSubmitting(true);

    try {
      const scheduledTimes = timesStr.split(',').map(t => t.trim()).filter(Boolean);
      await api.addMedication({
        name,
        dosage,
        frequency,
        scheduledTimes: scheduledTimes.length > 0 ? scheduledTimes : ['09:00'],
        startDate,
        prescribedBy,
        instructions,
        reminderEnabled,
      });

      setIsAddOpen(false);
      setName('');
      setDosage('');
      setInstructions('');
      loadData();
    } catch (err: any) {
      setAddError(err.message || 'Failed to save medication');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in text-[#26364A]">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-3xl border border-[#D7EBFB] shadow-[0_4px_20px_rgba(25,118,210,0.05)]">
        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E0F2F1] text-[#00796B] border border-[#B2DFDB] text-xs font-bold mb-2">
            <Pill className="w-3.5 h-3.5 text-[#26A69A]" /> Prescribed Medication Tracker
          </div>
          <h1 className="text-2xl font-black text-[#26364A] font-display">Medication Organizer</h1>
          <p className="text-xs text-[#546E7A] font-medium">
            Log doctor-prescribed medications, schedule dosage alerts, and confirm daily treatment adherence.
          </p>
        </div>

        <Button
          variant="primary"
          onClick={() => setIsAddOpen(true)}
          icon={<Plus className="w-4 h-4" />}
          className="bg-[#26A69A] hover:bg-[#00897B] text-white font-bold"
        >
          Add Prescribed Medicine
        </Button>
      </div>

      {/* Today's Dose Tracker */}
      <Card className="border-[#D7EBFB] shadow-[0_4px_24px_rgba(25,118,210,0.06)]">
        <div className="flex items-center gap-2.5 mb-4 pb-3 border-b border-[#EDF6FD]">
          <div className="p-2 rounded-xl bg-[#E0F2F1] text-[#00796B]">
            <Clock className="w-5 h-5 text-[#26A69A]" />
          </div>
          <div>
            <h3 className="text-base font-black text-[#26364A] font-display">Today's Dose Schedule</h3>
            <p className="text-xs text-[#546E7A]">Confirm doses taken to maintain accurate clinical compliance records</p>
          </div>
        </div>

        {todaySchedule.length === 0 ? (
          <div className="text-center py-8 text-xs font-semibold text-[#546E7A] bg-[#F4F9FD] rounded-2xl border border-[#D7EBFB]">
            No active medication doses scheduled for today.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {todaySchedule.map((dose, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between p-4 rounded-2xl border border-[#D7EBFB] bg-gradient-to-r from-white to-[#F4F9FD] hover:border-[#26A69A] transition-all shadow-2xs"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-[#1976D2] bg-white px-2.5 py-1 rounded-xl border border-[#D7EBFB] shadow-2xs flex items-center gap-1">
                      <Clock className="w-3 h-3 text-[#26A69A]" />
                      {dose.scheduledTime}
                    </span>
                    <span className="text-sm font-black text-[#26364A]">{dose.name}</span>
                  </div>
                  <div className="text-xs text-[#546E7A] mt-1.5 font-medium">
                    {dose.dosage} {dose.instructions ? `• ${dose.instructions}` : ''}
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  {dose.status === 'taken' ? (
                    <>
                      <Badge variant="success">✓ Taken</Badge>
                      <button
                        onClick={() => handleDeleteDose(dose.medicationId, dose.scheduledTime)}
                        className="p-1.5 rounded-xl border border-[#D7EBFB] hover:bg-rose-50 hover:text-rose-600 text-[#546E7A] transition-colors"
                        title="Delete Completed Dose"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  ) : dose.status === 'skipped' ? (
                    <>
                      <Badge variant="neutral">Skipped</Badge>
                      <button
                        onClick={() => handleDeleteDose(dose.medicationId, dose.scheduledTime)}
                        className="p-1.5 rounded-xl border border-[#D7EBFB] hover:bg-rose-50 hover:text-rose-600 text-[#546E7A] transition-colors"
                        title="Delete Dose"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => handleMarkDose(dose.medicationId, dose.scheduledTime, 'taken')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#2E7D32] hover:bg-[#1b5e20] text-white text-xs font-bold shadow-xs active:scale-95 transition-all"
                      >
                        <Check className="w-3.5 h-3.5" /> Take
                      </button>
                      <button
                        onClick={() => handleMarkDose(dose.medicationId, dose.scheduledTime, 'skipped')}
                        className="p-1.5 rounded-xl border border-[#D7EBFB] hover:bg-slate-100 text-[#546E7A] text-xs font-semibold transition-colors"
                        title="Skip dose"
                      >
                        Skip
                      </button>
                      <button
                        onClick={() => handleDeleteDose(dose.medicationId, dose.scheduledTime)}
                        className="p-1.5 rounded-xl border border-[#D7EBFB] hover:bg-rose-50 hover:text-rose-600 text-[#546E7A] transition-colors"
                        title="Delete Dose"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Active Medications List */}
      <div>
        <h3 className="text-lg font-bold text-midnight-950 mb-3">All Active Prescriptions</h3>
        {medications.length === 0 ? (
          <Card className="text-center py-8">
            <Pill className="w-10 h-10 text-midnight-200 mx-auto mb-2" />
            <p className="text-xs font-bold text-midnight-800">No medications logged yet</p>
            <p className="text-[11px] text-midnight-500 mt-0.5">Click 'Add Prescribed Medicine' to record doctor prescriptions</p>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {medications.map(med => (
              <Card key={med.id} className="flex flex-col justify-between">
                <div>
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-2">
                      <div className="p-2 rounded-xl bg-purple-50 text-purple-700">
                        <Pill className="w-4 h-4" />
                      </div>
                      <h4 className="text-sm font-bold text-midnight-950">{med.name}</h4>
                    </div>
                    <Badge variant={med.isActive ? 'success' : 'neutral'}>
                      {med.isActive ? 'Active' : 'Completed'}
                    </Badge>
                  </div>

                  <div className="mt-3 text-xs space-y-1 text-midnight-600">
                    <div><span className="font-semibold text-midnight-900">Dosage:</span> {med.dosage}</div>
                    <div><span className="font-semibold text-midnight-900">Frequency:</span> {med.frequency.replace('_', ' ')}</div>
                    <div><span className="font-semibold text-midnight-900">Scheduled:</span> {med.scheduledTimes.join(', ')}</div>
                    {med.prescribedBy && <div><span className="font-semibold text-midnight-900">Doctor:</span> {med.prescribedBy}</div>}
                    {med.instructions && <div><span className="font-semibold text-midnight-900">Note:</span> {med.instructions}</div>}
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-midnight-100 flex items-center justify-between text-[11px] text-midnight-400">
                  <span>Started on {med.startDate}</span>
                  <button
                    onClick={() => handleDeleteMedication(med.id, med.name)}
                    className="p-1.5 text-midnight-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors flex items-center gap-1 font-semibold text-xs"
                    title="Delete Prescribed Medicine"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Delete
                  </button>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Add Medication Modal */}
      <Modal isOpen={isAddOpen} onClose={() => setIsAddOpen(false)} title="Add Prescribed Medication">
        <form onSubmit={handleAddMedication} className="space-y-4">
          {addError && (
            <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{addError}</span>
            </div>
          )}

          <Input
            label="Medication Name"
            required
            placeholder="e.g. Amlodipine, Metformin, Paracetamol"
            value={name}
            onChange={e => setName(e.target.value)}
          />

          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Dosage"
              required
              placeholder="e.g. 500mg, 1 tablet"
              value={dosage}
              onChange={e => setDosage(e.target.value)}
            />

            <div>
              <label className="block text-sm font-semibold text-midnight-900 mb-1">Frequency</label>
              <select
                value={frequency}
                onChange={e => setFrequency(e.target.value)}
                className="w-full rounded-xl border border-midnight-200 bg-white text-midnight-950 text-sm py-2.5 px-3 focus:outline-none focus:ring-2 focus:ring-teal-500"
              >
                <option value="once_daily">Once Daily</option>
                <option value="twice_daily">Twice Daily</option>
                <option value="thrice_daily">Thrice Daily</option>
                <option value="as_needed">As Needed (SOS)</option>
              </select>
            </div>
          </div>

          <Input
            label="Scheduled Times (comma-separated, 24h format)"
            placeholder="09:00, 21:00"
            value={timesStr}
            onChange={e => setTimesStr(e.target.value)}
          />

          <Input
            label="Start Date"
            type="date"
            value={startDate}
            onChange={e => setStartDate(e.target.value)}
          />

          <Input
            label="Prescribing Professional"
            placeholder="e.g. Dr. Ananya Sharma"
            value={prescribedBy}
            onChange={e => setPrescribedBy(e.target.value)}
          />

          <Input
            label="Special Instructions"
            placeholder="e.g. Take with food, drink full glass of water"
            value={instructions}
            onChange={e => setInstructions(e.target.value)}
          />

          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="reminder"
              checked={reminderEnabled}
              onChange={e => setReminderEnabled(e.target.checked)}
              className="w-4 h-4 rounded text-teal-600 focus:ring-teal-500"
            />
            <label htmlFor="reminder" className="text-xs font-semibold text-midnight-800 cursor-pointer">
              Enable Daily Dose Reminders
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setIsAddOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" isLoading={isSubmitting}>
              Save Medication
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

