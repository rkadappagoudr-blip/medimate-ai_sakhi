import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Stethoscope,
  Mic,
  MicOff,
  AlertTriangle,
  Calendar,
  Clock,
  Video,
  MapPin,
  Check,
  Search,
  Sparkles,
} from 'lucide-react';
import { api } from '../../services/api';
import { useSpeech } from '../../hooks/useSpeech';
import { useSakhi } from '../../contexts/SakhiContext';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { Badge } from '../../components/ui/Badge';

export const ConsultDoctorPage: React.FC = () => {
  const [symptoms, setSymptoms] = useState('');
  const [doctors, setDoctors] = useState<any[]>([]);
  const [selectedSpecialty, setSelectedSpecialty] = useState('all');
  const [isLoading, setIsLoading] = useState(true);

  // Booking modal
  const [bookingDoctor, setBookingDoctor] = useState<any>(null);
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().split('T')[0]);
  const [availableSlots, setAvailableSlots] = useState<any[]>([]);
  const [selectedSlot, setSelectedSlot] = useState('');
  const [consultationType, setConsultationType] = useState<'in_person' | 'online'>('in_person');
  const [isBooking, setIsBooking] = useState(false);
  const [bookingSuccess, setBookingSuccess] = useState(false);
  const [bookingError, setBookingError] = useState('');

  const { isListening, startListening, stopListening } = useSpeech();
  const { openSakhi } = useSakhi();
  const navigate = useNavigate();

  // Emergency symptoms check
  const urgentKeywords = ['chest pain', 'heart attack', 'breathing', 'stroke', 'bleeding', 'unconscious', 'fainting'];
  const hasUrgentSymptoms = urgentKeywords.some(kw => symptoms.toLowerCase().includes(kw));

  useEffect(() => {
    api.getDoctors()
      .then(res => {
        if (res.success && res.data) setDoctors(res.data);
      })
      .finally(() => setIsLoading(false));
  }, []);

  useEffect(() => {
    if (bookingDoctor && selectedDate) {
      api.getAvailableSlots(bookingDoctor.id, selectedDate)
        .then(res => {
          if (res.success && res.data) {
            setAvailableSlots(res.data);
            const firstAvail = res.data.find((s: any) => s.available);
            if (firstAvail) setSelectedSlot(firstAvail.time);
          }
        })
        .catch(() => {});
    }
  }, [bookingDoctor, selectedDate]);

  const handleVoiceInput = () => {
    if (isListening) {
      stopListening();
    } else {
      startListening(text => {
        setSymptoms(prev => (prev ? `${prev} ${text}` : text));
      });
    }
  };

  const handleConfirmBooking = async () => {
    if (!selectedSlot) {
      setBookingError('Please choose an available time slot');
      return;
    }
    setBookingError('');
    setIsBooking(true);

    try {
      await api.bookAppointment({
        doctorId: bookingDoctor.id,
        date: selectedDate,
        timeSlot: selectedSlot,
        consultationType,
        symptoms: symptoms || undefined,
      });

      setBookingSuccess(true);
      window.dispatchEvent(new Event('medimate:notifications-refresh'));
      setTimeout(() => {
        setBookingSuccess(false);
        setBookingDoctor(null);
        navigate('/patient/appointments');
      }, 1500);
    } catch (err: any) {
      setBookingError(err.message || 'Slot conflict or booking failed');
    } finally {
      setIsBooking(false);
    }
  };

  const filteredDoctors = selectedSpecialty === 'all'
    ? doctors
    : doctors.filter(d => d.specialization?.toLowerCase().includes(selectedSpecialty.toLowerCase()));

  return (
    <div className="space-y-8 max-w-5xl mx-auto animate-fade-in text-[#26364A]">
      <div className="bg-white p-6 rounded-3xl border border-[#D7EBFB] shadow-[0_4px_20px_rgba(25,118,210,0.05)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E0F2F1] text-[#00796B] border border-[#B2DFDB] text-xs font-bold mb-2">
            <Stethoscope className="w-3.5 h-3.5 text-[#26A69A]" /> Verified Medical Specialist Network
          </div>
          <h1 className="text-2xl font-black text-[#26364A] font-display">Consult a Doctor</h1>
          <p className="text-xs text-[#546E7A] font-medium">
            Describe symptoms for AI triage, select certified medical specialists, and book in-person or telemedicine appointments.
          </p>
        </div>
      </div>

      {/* Emergency Guidance Banner */}
      {hasUrgentSymptoms && (
        <div className="p-4 rounded-3xl bg-red-600 text-white shadow-lg animate-pulse flex items-start gap-3">
          <AlertTriangle className="w-6 h-6 shrink-0 mt-0.5" />
          <div>
            <h4 className="text-sm font-black uppercase tracking-wide font-display">Potential Medical Emergency Alert</h4>
            <p className="text-xs text-red-100 mt-1 leading-relaxed font-medium">
              Your symptoms describe potentially critical conditions (such as chest pain or breathing difficulty).
              Do not delay for an online booking: Call <span className="font-bold underline text-white">112</span> (India Emergency) or visit the nearest hospital emergency room immediately!
            </p>
          </div>
        </div>
      )}

      {/* Symptom Checker Section */}
      <Card className="p-6 border-[#D7EBFB] shadow-[0_4px_20px_rgba(25,118,210,0.06)]">
        <h2 className="text-lg font-black text-[#26364A] flex items-center gap-2 font-display">
          <span>Clinical Symptom Triage</span>
        </h2>
        <p className="text-xs text-midnight-500 mt-0.5">
          Describe what hurts or any changes you have noticed in everyday language.
        </p>

        <div className="mt-4 relative">
          <textarea
            rows={3}
            placeholder="e.g. I have had a mild headache and fatigue for the past 2 days after taking my morning medicine..."
            value={symptoms}
            onChange={e => setSymptoms(e.target.value)}
            className="w-full rounded-2xl border border-midnight-200 p-4 text-sm text-midnight-950 placeholder:text-midnight-400 focus:outline-none focus:ring-2 focus:ring-teal-500"
          />

          <button
            type="button"
            onClick={handleVoiceInput}
            className={`absolute right-3.5 bottom-3.5 p-2 rounded-xl border transition-colors ${
              isListening
                ? 'bg-red-500 text-white animate-pulse'
                : 'bg-midnight-50 text-midnight-600 hover:bg-midnight-100 border-midnight-200'
            }`}
            title="Dictate symptoms by voice"
          >
            {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>
        </div>

        <div className="mt-3 flex items-center justify-between text-xs">
          <span className="text-midnight-400">
            {isListening ? '🎙️ Listening to your voice... Speak now' : 'Type or tap the microphone to dictate'}
          </span>
          <button
            type="button"
            onClick={() => {
              const trimmedSymptoms = symptoms.trim();
              openSakhi({
                context: {
                  type: 'consultation',
                  symptoms: trimmedSymptoms,
                  specialty: selectedSpecialty,
                  urgent: hasUrgentSymptoms,
                },
                initialPrompt: trimmedSymptoms
                  ? `I'm preparing to consult a doctor. Here are my symptoms: "${trimmedSymptoms}". Please give preliminary guidance, ask follow-up questions if needed, suggest which specialist would be right, and help me prepare questions for my doctor.`
                  : `I would like initial guidance before consulting a doctor${selectedSpecialty !== 'all' ? ` (${selectedSpecialty})` : ''}. Can you ask about my symptoms and help me prepare?`,
              });
            }}
            className="inline-flex items-center gap-1 font-bold text-teal-600 hover:underline"
          >
            <Sparkles className="w-3.5 h-3.5" /> Ask Sakhi for initial guidance
          </button>
        </div>
      </Card>

      {/* Doctor Discovery & Booking List */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-midnight-950">Verified Medical Specialists</h3>
            <p className="text-xs text-midnight-500">Board-certified physicians available for consultation</p>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={selectedSpecialty}
              onChange={e => setSelectedSpecialty(e.target.value)}
              className="rounded-xl border border-midnight-200 py-2 px-3 text-xs font-semibold text-midnight-800 focus:outline-none focus:ring-2 focus:ring-teal-500 bg-white"
            >
              <option value="all">All Specialties</option>
              <option value="Cardiologist">Cardiology</option>
              <option value="General Physician">General Medicine</option>
              <option value="Neurologist">Neurology</option>
              <option value="Pediatrician">Pediatrics</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredDoctors.map(doc => (
            <Card key={doc.id} className="flex flex-col justify-between hover:border-teal-300">
              <div className="space-y-3">
                <div className="flex items-start gap-3.5">
                  <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-midnight-900 to-ocean-800 text-white flex items-center justify-center font-bold text-base shadow-sm shrink-0">
                    {doc.fullName.replace('Dr. ', '').charAt(0)}
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <h4 className="text-sm font-bold text-midnight-950">{doc.fullName}</h4>
                      {doc.isVerified && (
                        <span className="px-1.5 py-0.5 rounded-md bg-teal-50 text-teal-700 text-[10px] font-bold border border-teal-200">
                          Verified
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-teal-700 font-semibold">{doc.specialization}</p>
                    <p className="text-[11px] text-midnight-500 flex items-center gap-1 mt-0.5">
                      <MapPin className="w-3 h-3 text-midnight-400" /> {doc.clinicName || 'MediMate Partner Clinic'}
                    </p>
                  </div>
                </div>

                {doc.bio && (
                  <p className="text-xs text-midnight-600 line-clamp-2 leading-relaxed">
                    {doc.bio}
                  </p>
                )}

                <div className="flex items-center gap-4 text-xs font-semibold text-midnight-700 pt-2 border-t border-midnight-100">
                  <div>Exp: <span className="text-midnight-950 font-bold">{doc.experience} yrs</span></div>
                  <div>Fee: <span className="text-midnight-950 font-bold">₹{doc.consultationFee}</span></div>
                  <div>License: <span className="text-midnight-500 font-mono text-[11px]">{doc.licenseNumber}</span></div>
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-midnight-100 flex items-center justify-between">
                <div className="flex items-center gap-1 text-[11px] text-midnight-500">
                  <Clock className="w-3.5 h-3.5 text-teal-600" /> Slots Today & Tomorrow
                </div>
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => {
                    setBookingDoctor(doc);
                    setSelectedSlot('');
                  }}
                >
                  Book Appointment
                </Button>
              </div>
            </Card>
          ))}
        </div>
      </div>

      {/* Appointment Booking Modal */}
      {bookingDoctor && (
        <Modal isOpen={!!bookingDoctor} onClose={() => setBookingDoctor(null)} title={`Book Consultation with ${bookingDoctor.fullName}`}>
          <div className="space-y-4">
            {bookingSuccess ? (
              <div className="p-6 text-center space-y-3 bg-teal-50 rounded-2xl border border-teal-200">
                <Check className="w-12 h-12 text-teal-600 mx-auto" />
                <h4 className="text-base font-bold text-teal-950">Appointment Confirmed!</h4>
                <p className="text-xs text-teal-800">
                  Scheduled for {selectedDate} at {selectedSlot} with {bookingDoctor.fullName}. Redirecting to your appointments...
                </p>
              </div>
            ) : (
              <>
                {bookingError && (
                  <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
                    {bookingError}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-midnight-900 mb-1">Select Consultation Type</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setConsultationType('in_person')}
                      className={`p-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-all ${
                        consultationType === 'in_person'
                          ? 'bg-teal-50 border-teal-500 text-teal-900'
                          : 'border-midnight-200 text-midnight-600 bg-white'
                      }`}
                    >
                      <MapPin className="w-4 h-4 text-emerald-600" /> In-Person Visit
                    </button>
                    <button
                      type="button"
                      onClick={() => setConsultationType('online')}
                      className={`p-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-all ${
                        consultationType === 'online'
                          ? 'bg-teal-50 border-teal-500 text-teal-900'
                          : 'border-midnight-200 text-midnight-600 bg-white'
                      }`}
                    >
                      <Video className="w-4 h-4 text-purple-600" /> Online Video
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-midnight-900 mb-1">Appointment Date</label>
                  <input
                    type="date"
                    min={new Date().toISOString().split('T')[0]}
                    value={selectedDate}
                    onChange={e => setSelectedDate(e.target.value)}
                    className="w-full rounded-xl border border-midnight-200 p-2.5 text-xs text-midnight-950 focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-midnight-900 mb-1.5">Available Time Slots</label>
                  <div className="grid grid-cols-4 gap-2">
                    {availableSlots.map(slot => (
                      <button
                        key={slot.time}
                        disabled={!slot.available}
                        onClick={() => setSelectedSlot(slot.time)}
                        type="button"
                        className={`py-2 px-1 text-xs font-semibold rounded-xl border text-center transition-all ${
                          !slot.available
                            ? 'bg-midnight-50 text-midnight-300 border-midnight-100 cursor-not-allowed line-through'
                            : selectedSlot === slot.time
                            ? 'bg-teal-600 text-white border-teal-600 shadow-sm'
                            : 'bg-white text-midnight-800 border-midnight-200 hover:border-teal-400'
                        }`}
                      >
                        {slot.time}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-4 border-t border-midnight-100">
                  <Button variant="ghost" onClick={() => setBookingDoctor(null)}>
                    Cancel
                  </Button>
                  <Button variant="primary" onClick={handleConfirmBooking} isLoading={isBooking}>
                    Confirm Booking (₹{bookingDoctor.consultationFee})
                  </Button>
                </div>
              </>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
};

