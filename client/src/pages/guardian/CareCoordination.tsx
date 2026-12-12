import React, { useState, useEffect } from 'react';
import { Activity, Calendar, Stethoscope, Check, AlertCircle, Plus, Trash2 } from 'lucide-react';
import { api } from '../../services/api';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { Badge } from '../../components/ui/Badge';

export const CareCoordinationPage: React.FC = () => {
  const [patients, setPatients] = useState<any[]>([]);
  const [doctors, setDoctors] = useState<any[]>([]);
  const [selectedPatientId, setSelectedPatientId] = useState('');
  const [careNotes, setCareNotes] = useState<Array<{ id: string; note: string; createdAt?: string }>>([]);
  const [newNote, setNewNote] = useState('');
  const [isSavingNote, setIsSavingNote] = useState(false);

  // Booking modal
  const [isBookModalOpen, setIsBookModalOpen] = useState(false);
  const [selectedDoctorId, setSelectedDoctorId] = useState('');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [timeSlot, setTimeSlot] = useState('10:00');
  const [consultType, setConsultType] = useState<'in_person' | 'online'>('in_person');
  const [isBooking, setIsBooking] = useState(false);
  const [bookSuccess, setBookSuccess] = useState(false);
  const [bookError, setBookError] = useState('');

  useEffect(() => {
    Promise.all([api.getMyPatients(), api.getDoctors()]).then(([pRes, dRes]) => {
      if (pRes.success && pRes.data) {
        setPatients(pRes.data);
        if (pRes.data.length > 0) setSelectedPatientId(pRes.data[0].patientUserId);
      }
      if (dRes.success && dRes.data) {
        setDoctors(dRes.data);
        if (dRes.data.length > 0) setSelectedDoctorId(dRes.data[0].id);
      }
    });
  }, []);

  useEffect(() => {
    if (!selectedPatientId) {
      setCareNotes([]);
      return;
    }
    api.getCareNotes(selectedPatientId)
      .then(res => {
        if (res.success && Array.isArray(res.data)) {
          setCareNotes(res.data);
        }
      })
      .catch(() => setCareNotes([]));
  }, [selectedPatientId]);

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNote.trim() || !selectedPatientId) return;
    setIsSavingNote(true);
    try {
      const res = await api.addCareNote(selectedPatientId, newNote.trim());
      if (res.success && res.data) {
        setCareNotes(prev => [res.data, ...prev]);
        setNewNote('');
      }
    } catch (err: any) {
      alert(err?.message || 'Failed to save care note');
    } finally {
      setIsSavingNote(false);
    }
  };

  const handleDeleteNote = async (noteId: string) => {
    try {
      await api.deleteCareNote(noteId);
      setCareNotes(prev => prev.filter(n => n.id !== noteId));
    } catch (err: any) {
      alert(err?.message || 'Failed to delete care note');
    }
  };

  const handleBookOnBehalf = async () => {
    if (!selectedDoctorId || !selectedPatientId) {
      setBookError('Please select both a patient and a doctor.');
      return;
    }
    setBookError('');
    setIsBooking(true);
    try {
      await api.bookAppointment({
        doctorId: selectedDoctorId,
        patientId: selectedPatientId,
        date,
        timeSlot,
        consultationType: consultType,
        symptoms: 'Booked by authorized guardian on behalf of patient',
      });
      setBookSuccess(true);
      setTimeout(() => {
        setBookSuccess(false);
        setIsBookModalOpen(false);
      }, 1500);
    } catch (err: any) {
      setBookError(err?.message || 'Failed to book appointment. Please try another slot.');
    } finally {
      setIsBooking(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-midnight-950">Care Coordination</h1>
          <p className="text-xs text-midnight-500">
            Coordinate appointments and manage care tasks for your loved ones.
          </p>
        </div>

        <Button
          variant="primary"
          onClick={() => setIsBookModalOpen(true)}
          icon={<Calendar className="w-4 h-4" />}
          disabled={patients.length === 0}
        >
          Book Appointment for Patient
        </Button>
      </div>

      {/* Patient Selector */}
      {patients.length > 0 && (
        <Card className="p-4 bg-white">
          <label className="block text-xs font-bold text-midnight-900 mb-1">Select Family Member to Coordinate</label>
          <select
            value={selectedPatientId}
            onChange={e => setSelectedPatientId(e.target.value)}
            className="w-full rounded-xl border border-midnight-200 py-2.5 px-3 text-sm text-midnight-900 font-semibold focus:outline-none focus:ring-2 focus:ring-teal-500"
          >
            {patients.map(p => (
              <option key={p.patientUserId} value={p.patientUserId}>
                {p.patientName} ({p.relationshipType})
              </option>
            ))}
          </select>
        </Card>
      )}

      {/* Care Tasks & Notes */}
      <Card>
        <h3 className="text-base font-bold text-midnight-950 mb-3 flex items-center gap-2">
          <Activity className="w-5 h-5 text-teal-600" /> Daily Care Coordination Notes
        </h3>

        <form onSubmit={handleAddNote} className="flex gap-2 mb-4">
          <input
            type="text"
            placeholder="Add a care coordination reminder (e.g. Call pharmacy for refill)..."
            value={newNote}
            onChange={e => setNewNote(e.target.value)}
            className="flex-1 rounded-xl border border-midnight-200 px-3.5 py-2.5 text-xs text-midnight-950 focus:outline-none focus:ring-2 focus:ring-teal-500"
          />
          <Button type="submit" variant="primary" size="sm" isLoading={isSavingNote} disabled={!selectedPatientId}>
            Add Note
          </Button>
        </form>

        <div className="space-y-2">
          {careNotes.length === 0 ? (
            <p className="text-xs text-midnight-500 py-3 text-center">No care notes currently. Add one above.</p>
          ) : (
            careNotes.map(item => (
              <div key={item.id} className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-white border border-[#D7EBFB] text-xs text-[#26364A] shadow-2xs group">
                <div className="flex items-center gap-2.5 flex-1">
                  <span className="w-2 h-2 rounded-full bg-[#26A69A] shrink-0" />
                  <span className="font-medium">{item.note}</span>
                </div>
                <button
                  onClick={() => handleDeleteNote(item.id)}
                  className="p-1.5 text-[#546E7A] hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors"
                  title="Delete Note"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </Card>

      {/* Book Appointment Modal */}
      <Modal isOpen={isBookModalOpen} onClose={() => setIsBookModalOpen(false)} title="Book Appointment on Behalf of Patient">
        <div className="space-y-4">
          {bookSuccess ? (
            <div className="p-6 text-center space-y-3 bg-teal-50 rounded-2xl border border-teal-200">
              <Check className="w-10 h-10 text-teal-600 mx-auto" />
              <h4 className="text-base font-bold text-teal-950">Appointment Successfully Booked!</h4>
              <p className="text-xs text-teal-800">The consultation has been added to the patient’s record.</p>
            </div>
          ) : (
            <>
              {bookError && (
                <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 text-red-700 text-xs font-semibold rounded-xl">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{bookError}</span>
                </div>
              )}
              <div>
                <label className="block text-xs font-bold text-midnight-900 mb-1">Select Doctor</label>
                <select
                  value={selectedDoctorId}
                  onChange={e => setSelectedDoctorId(e.target.value)}
                  className="w-full rounded-xl border border-midnight-200 p-2.5 text-xs font-semibold text-midnight-950 focus:outline-none focus:ring-2 focus:ring-teal-500 bg-white"
                >
                  {doctors.map(d => (
                    <option key={d.id} value={d.id}>
                      {d.fullName} ({d.specialization}) - ₹{d.consultationFee}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-midnight-900 mb-1">Date</label>
                  <input
                    type="date"
                    min={new Date().toISOString().split('T')[0]}
                    value={date}
                    onChange={e => setDate(e.target.value)}
                    className="w-full rounded-xl border border-midnight-200 p-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-midnight-900 mb-1">Time Slot</label>
                  <select
                    value={timeSlot}
                    onChange={e => setTimeSlot(e.target.value)}
                    className="w-full rounded-xl border border-midnight-200 p-2 text-xs bg-white"
                  >
                    <option value="09:30">09:30 AM</option>
                    <option value="10:00">10:00 AM</option>
                    <option value="11:30">11:30 AM</option>
                    <option value="14:30">02:30 PM</option>
                    <option value="16:00">04:00 PM</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-midnight-900 mb-1">Consultation Mode</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setConsultType('in_person')}
                    className={`p-2.5 rounded-xl border text-xs font-bold ${
                      consultType === 'in_person' ? 'bg-teal-50 border-teal-500 text-teal-900' : 'bg-white'
                    }`}
                  >
                    In-Person Visit
                  </button>
                  <button
                    type="button"
                    onClick={() => setConsultType('online')}
                    className={`p-2.5 rounded-xl border text-xs font-bold ${
                      consultType === 'online' ? 'bg-teal-50 border-teal-500 text-teal-900' : 'bg-white'
                    }`}
                  >
                    Online Video
                  </button>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-midnight-100">
                <Button variant="ghost" onClick={() => setIsBookModalOpen(false)}>
                  Cancel
                </Button>
                <Button variant="primary" onClick={handleBookOnBehalf} isLoading={isBooking}>
                  Confirm Appointment
                </Button>
              </div>
            </>
          )}
        </div>
      </Modal>
    </div>
  );
};

