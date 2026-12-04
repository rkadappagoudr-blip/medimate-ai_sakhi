import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Calendar, Clock, Video, MapPin, XCircle, Stethoscope, AlertCircle, FileText, Trash2, Send, Check, Activity } from 'lucide-react';
import { api } from '../../services/api';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Modal } from '../../components/ui/Modal';
import { Input } from '../../components/ui/Input';

export const AppointmentsPage: React.FC = () => {
  const [appointments, setAppointments] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [tab, setTab] = useState<'upcoming' | 'past'>('upcoming');

  // Cancel modal
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [selectedApptId, setSelectedApptId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [isCancelling, setIsCancelling] = useState(false);

  // Send to Doctor modal
  const [isSendModalOpen, setIsSendModalOpen] = useState(false);
  const [selectedDoctorForSend, setSelectedDoctorForSend] = useState<any | null>(null);
  const [sendUpdateText, setSendUpdateText] = useState('');
  const [includeVitals, setIncludeVitals] = useState(true);
  const [includeReports, setIncludeReports] = useState(true);
  const [isSendingToDoctor, setIsSendingToDoctor] = useState(false);
  const [sendSuccessMsg, setSendSuccessMsg] = useState('');

  const navigate = useNavigate();

  const loadAppointments = async () => {
    setIsLoading(true);
    try {
      const res = await api.getAppointments();
      if (res.success && res.data) setAppointments(res.data);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadAppointments();
  }, []);

  const handleCancel = async () => {
    if (!selectedApptId) return;
    setIsCancelling(true);
    try {
      await api.cancelAppointment(selectedApptId, cancelReason);
      setCancelModalOpen(false);
      setSelectedApptId(null);
      setCancelReason('');
      loadAppointments();
    } finally {
      setIsCancelling(false);
    }
  };

  const handleDeleteAppointment = async (id: string, date: string, docName: string) => {
    if (window.confirm(`Permanently delete appointment record with ${docName} on ${date}?`)) {
      try {
        await api.deleteAppointment(id);
        loadAppointments();
      } catch (err: any) {
        alert(err.message || 'Failed to delete appointment');
      }
    }
  };

  const handleSendToDoctor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDoctorForSend || !sendUpdateText.trim()) return;
    setIsSendingToDoctor(true);
    setSendSuccessMsg('');

    try {
      await api.sendRecordsToDoctor({
        doctorId: selectedDoctorForSend.id,
        message: sendUpdateText.trim(),
        includeVitals,
        includeReports,
      });

      setSendSuccessMsg(`Health update & records successfully dispatched to ${selectedDoctorForSend.name}!`);
      setTimeout(() => {
        setSendSuccessMsg('');
        setIsSendModalOpen(false);
        setSendUpdateText('');
      }, 2000);
    } catch (err: any) {
      alert(err.message || 'Failed to send update to doctor');
    } finally {
      setIsSendingToDoctor(false);
    }
  };

  const todayStr = new Date().toISOString().split('T')[0];
  const upcomingList = appointments.filter(a => a.date >= todayStr && a.status !== 'cancelled');
  const pastList = appointments.filter(a => a.date < todayStr || a.status === 'cancelled');

  const displayList = tab === 'upcoming' ? upcomingList : pastList;

  return (
    <div className="space-y-6 animate-fade-in text-[#26364A]">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-3xl border border-[#D7EBFB] shadow-[0_4px_20px_rgba(25,118,210,0.05)]">
        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E0F2F1] text-[#00796B] border border-[#B2DFDB] text-xs font-bold mb-2">
            <Calendar className="w-3.5 h-3.5 text-[#26A69A]" /> Clinical Schedule & Consultations
          </div>
          <h1 className="text-2xl font-black text-[#26364A] font-display">Appointments & Consultations</h1>
          <p className="text-xs text-[#546E7A] font-medium">
            View scheduled visits, telemedicine video links, and follow-up clinical instructions.
          </p>
        </div>

        <Button
          variant="primary"
          onClick={() => navigate('/patient/consult')}
          icon={<Stethoscope className="w-4 h-4" />}
          className="bg-[#26A69A] hover:bg-[#00897B] text-white font-bold"
        >
          Book New Consultation
        </Button>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 border-b border-[#D7EBFB]">
        <button
          onClick={() => setTab('upcoming')}
          className={`py-3 px-5 text-xs font-black border-b-2 transition-all ${
            tab === 'upcoming'
              ? 'border-[#1976D2] text-[#1976D2] bg-white rounded-t-xl'
              : 'border-transparent text-[#546E7A] hover:text-[#26364A]'
          }`}
        >
          Upcoming ({upcomingList.length})
        </button>
        <button
          onClick={() => setTab('past')}
          className={`py-3 px-4 text-xs font-bold border-b-2 transition-all ${
            tab === 'past'
              ? 'border-teal-600 text-teal-700'
              : 'border-transparent text-midnight-400 hover:text-midnight-800'
          }`}
        >
          Past & Cancelled ({pastList.length})
        </button>
      </div>

      {displayList.length === 0 ? (
        <Card className="text-center py-12">
          <Calendar className="w-12 h-12 text-midnight-200 mx-auto mb-3" />
          <h3 className="text-base font-bold text-midnight-950">
            {tab === 'upcoming' ? 'No upcoming appointments' : 'No past appointments on record'}
          </h3>
          <p className="text-xs text-midnight-500 mt-1 max-w-sm mx-auto">
            Consult verified cardiologists, physicians, and specialists for in-person or video appointments.
          </p>
          {tab === 'upcoming' && (
            <Button
              variant="primary"
              size="sm"
              className="mt-4"
              onClick={() => navigate('/patient/consult')}
            >
              Find a Doctor
            </Button>
          )}
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {displayList.map(appt => (
            <Card key={appt.id} className="flex flex-col justify-between">
              <div className="space-y-3">
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="text-base font-bold text-midnight-950">{appt.doctorName || 'Doctor'}</h3>
                    <p className="text-xs text-teal-700 font-semibold">{appt.doctorSpecialization}</p>
                    {appt.clinicName && (
                      <p className="text-[11px] text-midnight-500 flex items-center gap-1 mt-0.5">
                        <MapPin className="w-3 h-3 text-midnight-400" /> {appt.clinicName}
                      </p>
                    )}
                  </div>

                  <Badge variant={appt.status === 'confirmed' ? 'success' : appt.status === 'cancelled' ? 'danger' : 'info'}>
                    {appt.status}
                  </Badge>
                </div>

                <div className="flex items-center gap-3 p-3 rounded-2xl bg-midnight-50/70 border border-midnight-100 text-xs">
                  <div className="flex items-center gap-1.5 text-midnight-800 font-bold">
                    <Calendar className="w-4 h-4 text-ocean-600" />
                    {appt.date}
                  </div>
                  <span className="text-midnight-300">•</span>
                  <div className="flex items-center gap-1.5 text-midnight-800 font-bold">
                    <Clock className="w-4 h-4 text-teal-600" />
                    {appt.timeSlot}
                  </div>
                  <span className="text-midnight-300">•</span>
                  <div className="flex items-center gap-1 text-midnight-600 capitalize">
                    {appt.consultationType === 'online' ? (
                      <>
                        <Video className="w-4 h-4 text-purple-600" /> Online Video
                      </>
                    ) : (
                      <>
                        <MapPin className="w-4 h-4 text-emerald-600" /> In-Person
                      </>
                    )}
                  </div>
                </div>

                {appt.symptoms && (
                  <div className="text-xs text-midnight-600">
                    <span className="font-semibold text-midnight-900">Reported Symptoms: </span>
                    {appt.symptoms}
                  </div>
                )}

                {appt.followUpInstructions && (
                  <div className="p-3 rounded-xl bg-teal-50 border border-teal-200 text-xs text-teal-900">
                    <span className="font-bold flex items-center gap-1 mb-1">
                      <FileText className="w-3.5 h-3.5" /> Doctor Follow-Up Instructions:
                    </span>
                    {appt.followUpInstructions}
                  </div>
                )}
              </div>

              <div className="mt-4 pt-3 border-t border-[#EDF6FD] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleDeleteAppointment(appt.id, appt.date, appt.doctorName || 'Doctor')}
                    className="p-1.5 text-[#546E7A] hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors flex items-center gap-1 text-xs font-semibold"
                    title="Delete Record"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Delete
                  </button>

                  <button
                    onClick={() => {
                      setSelectedDoctorForSend({
                        id: appt.doctorId || appt.doctorUserId || 'doc-1',
                        name: appt.doctorName || 'Attending Physician',
                        date: appt.date,
                      });
                      setIsSendModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#EDF6FD] text-[#0D47A1] hover:bg-[#D7EBFB] border border-[#D7EBFB] text-xs font-bold transition-all shadow-2xs"
                    title="Send Health Records to this Doctor"
                  >
                    <Send className="w-3.5 h-3.5 text-[#1976D2]" /> Send Records to Doctor
                  </button>
                </div>

                {appt.status !== 'cancelled' && appt.status !== 'completed' && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-red-600 hover:bg-red-50 text-xs"
                    onClick={() => {
                      setSelectedApptId(appt.id);
                      setCancelModalOpen(true);
                    }}
                  >
                    Cancel Appointment
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Cancel Confirmation Modal */}
      <Modal isOpen={cancelModalOpen} onClose={() => setCancelModalOpen(false)} title="Cancel Appointment">
        <div className="space-y-4">
          <p className="text-xs text-midnight-600">
            Are you sure you want to cancel this appointment? Your booked time slot will be released.
          </p>

          <Input
            label="Reason for Cancellation (Optional)"
            placeholder="e.g. Schedule conflict, feeling better"
            value={cancelReason}
            onChange={e => setCancelReason(e.target.value)}
          />

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setCancelModalOpen(false)}>
              Keep Appointment
            </Button>
            <Button variant="danger" onClick={handleCancel} isLoading={isCancelling}>
              Confirm Cancellation
            </Button>
          </div>
        </div>
      </Modal>
      {/* Send Health Records to Doctor Modal */}
      <Modal
        isOpen={isSendModalOpen}
        onClose={() => setIsSendModalOpen(false)}
        title={`Send Clinical Update to ${selectedDoctorForSend?.name || 'Doctor'}`}
      >
        <form onSubmit={handleSendToDoctor} className="space-y-4">
          <p className="text-xs text-[#546E7A]">
            Share your latest health status, vitals, and diagnostic reports directly with your consulting doctor.
          </p>

          {sendSuccessMsg && (
            <div className="flex items-center gap-2 p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold rounded-xl">
              <Check className="w-4 h-4 shrink-0" />
              <span>{sendSuccessMsg}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-[#26364A] mb-1">
              Clinical Update / Symptoms Note
            </label>
            <textarea
              required
              rows={3}
              placeholder="e.g. Doctor, my blood pressure reading this morning was 120/80. I completed my course of antibiotics and feel much better."
              value={sendUpdateText}
              onChange={e => setSendUpdateText(e.target.value)}
              className="w-full rounded-xl border border-[#D7EBFB] p-3 text-xs text-[#26364A] font-semibold focus:outline-none focus:ring-2 focus:ring-[#26A69A]"
            />
          </div>

          <div className="space-y-2 pt-2 border-t border-[#EDF6FD]">
            <span className="text-xs font-bold text-[#26364A] block">Attachments to Include:</span>
            
            <label className="flex items-center gap-2 text-xs font-semibold text-[#26364A] cursor-pointer">
              <input
                type="checkbox"
                checked={includeVitals}
                onChange={e => setIncludeVitals(e.target.checked)}
                className="rounded border-[#D7EBFB] text-[#1976D2] focus:ring-[#26A69A]"
              />
              <span>Attach Latest Recorded Clinical Vitals (BP, Pulse, Blood Glucose, SpO2)</span>
            </label>

            <label className="flex items-center gap-2 text-xs font-semibold text-[#26364A] cursor-pointer">
              <input
                type="checkbox"
                checked={includeReports}
                onChange={e => setIncludeReports(e.target.checked)}
                className="rounded border-[#D7EBFB] text-[#1976D2] focus:ring-[#26A69A]"
              />
              <span>Attach Recent Diagnostic Reports and AI Summaries</span>
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[#EDF6FD]">
            <Button type="button" variant="ghost" onClick={() => setIsSendModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" isLoading={isSendingToDoctor} icon={<Send className="w-4 h-4" />}>
              Send to Doctor
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
