import React, { useState, useEffect, useRef, useCallback } from 'react';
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
  Navigation,
  Loader2,
  Car,
  Bike,
  Footprints,
  LocateFixed,
  Building2,
} from 'lucide-react';
import { api } from '../../services/api';
import { launchPhoneDialer } from '../../services/platformActions';
import { useSpeech } from '../../hooks/useSpeech';
import { useSakhi } from '../../contexts/SakhiContext';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { ClinicResultCard, DiscoveryBookingModal } from '../../components/sakhi/SakhiDiscoveryCards';
import type {
  DiscoveredClinic,
  DiscoverySearchResult,
  LocationSuggestion,
  TravelMode,
} from '../../../../shared/types';

export const ConsultDoctorPage: React.FC = () => {
  const [symptoms, setSymptoms] = useState('');
  const [doctors, setDoctors] = useState<any[]>([]);
  const [selectedSpecialty, setSelectedSpecialty] = useState('all');
  const [isLoading, setIsLoading] = useState(true);

  // Location tracking & nearby clinic/hospital discovery state
  const [locationMode, setLocationMode] = useState<'geolocation' | 'manual'>('geolocation');
  const [isTrackingLocation, setIsTrackingLocation] = useState(false);
  const [trackedCoords, setTrackedCoords] = useState<{ lat: number; lng: number; accuracy?: number } | null>(null);
  const [actualLocationLabel, setActualLocationLabel] = useState<string>('');
  const [manualQuery, setManualQuery] = useState('');
  const [locationSuggestions, setLocationSuggestions] = useState<LocationSuggestion[]>([]);
  const [isSuggestingLocations, setIsSuggestingLocations] = useState(false);
  const [travelMode, setTravelMode] = useState<TravelMode>('driving');
  const [isDiscovering, setIsDiscovering] = useState(false);
  const [discoveryError, setDiscoveryError] = useState<string | null>(null);
  const [discoveryResult, setDiscoveryResult] = useState<DiscoverySearchResult | null>(null);
  const [selectedDiscoveredClinic, setSelectedDiscoveredClinic] = useState<DiscoveredClinic | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const lastSearchedCoordsRef = useRef<{ lat: number; lng: number } | null>(null);

  // Booking modal for MediMate verified specialists list
  const todayStr = new Date().toISOString().split('T')[0];
  const [bookingDoctor, setBookingDoctor] = useState<any>(null);
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [availableSlots, setAvailableSlots] = useState<any[]>([]);
  const [selectedSlot, setSelectedSlot] = useState('');
  const [slotShiftNotice, setSlotShiftNotice] = useState<string | null>(null);
  const autoShiftedDateRef = useRef<string | null>(null);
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

  // Stop geolocation watcher on unmount
  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  // Autocomplete for manual location input
  useEffect(() => {
    const trimmed = manualQuery.trim();
    if (locationMode !== 'manual' || trimmed.length < 3) {
      setLocationSuggestions([]);
      return;
    }

    const timer = setTimeout(async () => {
      setIsSuggestingLocations(true);
      try {
        const res = await api.suggestLocations(trimmed);
        if (res.success && Array.isArray(res.data)) {
          setLocationSuggestions(res.data);
        }
      } catch {
        setLocationSuggestions([]);
      } finally {
        setIsSuggestingLocations(false);
      }
    }, 320);

    return () => clearTimeout(timer);
  }, [manualQuery, locationMode]);

  const runNearbyDiscovery = useCallback(
    async (opts?: {
      source?: 'geolocation' | 'manual';
      coords?: { lat: number; lng: number };
      query?: string;
      mode?: TravelMode;
    }) => {
      const source = opts?.source || locationMode;
      const mode = opts?.mode || travelMode;
      const coords = opts?.coords || trackedCoords;
      const queryText = (opts?.query ?? manualQuery).trim();

      if (source === 'geolocation' && !coords) {
        setDiscoveryError('Please allow device location tracking or enter an area/city/PIN manually.');
        return;
      }
      if (source === 'manual' && queryText.length < 2) {
        setDiscoveryError('Please enter at least 2 characters for an area, city, or 6-digit PIN code.');
        return;
      }

      setIsDiscovering(true);
      setDiscoveryError(null);
      try {
        const res = await api.searchClinics({
          symptoms: symptoms.trim() || undefined,
          specialty: selectedSpecialty !== 'all' ? selectedSpecialty : undefined,
          locationSource: source,
          consentGranted: true,
          lat: source === 'geolocation' ? coords?.lat : undefined,
          lng: source === 'geolocation' ? coords?.lng : undefined,
          manualQuery: source === 'manual' ? queryText : undefined,
          travelMode: mode,
        });

        if (!res.success) {
          setDiscoveryError(res.error || 'Could not search nearby clinics right now.');
          return;
        }
        if (res.data?.emergency?.isEmergency) {
          setDiscoveryError(res.data.emergency.message);
          setDiscoveryResult(null);
          return;
        }

        setDiscoveryResult(res.data);
        if (res.data?.location?.label) {
          setActualLocationLabel(res.data.location.label);
        }
      } catch (err: any) {
        setDiscoveryError(err?.message || 'Failed to search nearby clinics and hospitals.');
      } finally {
        setIsDiscovering(false);
      }
    },
    [locationMode, travelMode, trackedCoords, manualQuery, symptoms, selectedSpecialty]
  );

  const stopLiveTracking = useCallback(() => {
    if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setIsTrackingLocation(false);
  }, []);

  const startLiveLocationTracking = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setDiscoveryError('Device geolocation is not supported in this browser. Please enter your area or PIN manually.');
      setLocationMode('manual');
      return;
    }

    setLocationMode('geolocation');
    setDiscoveryError(null);
    setIsTrackingLocation(true);

    const handlePosition = async (pos: GeolocationPosition) => {
      const nextCoords = {
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracy: Math.round(pos.coords.accuracy),
      };
      setTrackedCoords(nextCoords);

      // Only re-reverse-geocode & search if first fix or moved > ~250m
      const prev = lastSearchedCoordsRef.current;
      const movedSignificantly =
        !prev ||
        Math.abs(prev.lat - nextCoords.lat) > 0.0025 ||
        Math.abs(prev.lng - nextCoords.lng) > 0.0025;

      if (movedSignificantly) {
        lastSearchedCoordsRef.current = { lat: nextCoords.lat, lng: nextCoords.lng };
        try {
          const rev = await api.reverseGeocode(nextCoords.lat, nextCoords.lng, true);
          if (rev.success && rev.data?.label) {
            setActualLocationLabel(rev.data.label);
          }
        } catch {
          // Non-fatal
        }
        await runNearbyDiscovery({ source: 'geolocation', coords: nextCoords });
      }
    };

    const handleGeoError = (err: GeolocationPositionError) => {
      stopLiveTracking();
      const msg =
        err.code === err.PERMISSION_DENIED
          ? 'Location permission was denied. Please enter your area, city, or PIN code manually below.'
          : 'Could not determine your GPS location. Please enter your area, city, or PIN code manually.';
      setDiscoveryError(msg);
      setLocationMode('manual');
    };

    navigator.geolocation.getCurrentPosition(handlePosition, handleGeoError, {
      enableHighAccuracy: true,
      timeout: 10000,
      maximumAge: 30000,
    });

    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
    }
    watchIdRef.current = navigator.geolocation.watchPosition(handlePosition, () => {}, {
      enableHighAccuracy: true,
      maximumAge: 30000,
      timeout: 15000,
    });
  }, [runNearbyDiscovery, stopLiveTracking]);

  useEffect(() => {
    if (bookingDoctor && selectedDate) {
      const autoNext = selectedDate === todayStr;
      api.getDiscoverySlots(bookingDoctor.id, selectedDate, autoNext)
        .then(res => {
          if (res.success && res.data) {
            const fetched = res.data.slots || [];
            if (res.data.shiftedFromRequestedDate && res.data.resolvedDate) {
              autoShiftedDateRef.current = res.data.resolvedDate;
              setSlotShiftNotice(
                `No slots left on ${selectedDate} — showing earliest available slots for ${res.data.resolvedDate}.`
              );
              setSelectedDate(res.data.resolvedDate);
            } else if (autoShiftedDateRef.current !== selectedDate) {
              setSlotShiftNotice(null);
            }
            setAvailableSlots(fetched);
            const firstAvail = fetched.find((s: any) => s.available);
            setSelectedSlot(firstAvail ? firstAvail.time : '');
          }
        })
        .catch(() => {});
    }
  }, [bookingDoctor, selectedDate, todayStr]);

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
        <div className="p-4 rounded-3xl bg-red-600 text-white shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-6 h-6 shrink-0 mt-0.5" />
            <div>
              <h4 className="text-sm font-black uppercase tracking-wide font-display">Potential Medical Emergency Alert</h4>
              <p className="text-xs text-red-100 mt-1 leading-relaxed font-medium">
                Your symptoms describe potentially critical conditions (such as chest pain or breathing difficulty).
                Do not delay for an online booking: Call 112 (India Emergency) or visit the nearest hospital emergency room immediately!
              </p>
            </div>
          </div>
          <a
            href="tel:112"
            onClick={() => launchPhoneDialer('112')}
            className="px-4 py-2.5 rounded-2xl bg-white text-red-700 hover:bg-red-50 font-black text-xs inline-flex items-center justify-center gap-1.5 shadow-md shrink-0"
          >
            Call 112 Now
          </a>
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

      {/* Location Tracking & Nearby Clinic / Hospital Search */}
      <Card className="p-6 border-[#D7EBFB] shadow-[0_4px_20px_rgba(25,118,210,0.06)] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-[#26364A] flex items-center gap-2 font-display">
              <LocateFixed className="w-5 h-5 text-teal-600" />
              <span>Nearby Clinics & Hospitals Finder</span>
            </h2>
            <p className="text-xs text-midnight-500 mt-0.5">
              Track your live location or enter an area/PIN to find nearby related clinics and hospitals. If none are close by, search distance automatically expands to your actual city and available slots.
            </p>
          </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                navigate('/patient/clinic-map', {
                  state: {
                    initialResult: discoveryResult,
                    initialCoords: trackedCoords,
                    initialLocationLabel: actualLocationLabel,
                    initialManualQuery: manualQuery,
                    initialLocationMode: locationMode,
                    initialSpecialty: selectedSpecialty,
                    initialSymptoms: symptoms,
                    initialTravelMode: travelMode,
                  },
                })
              }
              icon={<MapPin className="w-3.5 h-3.5" />}
            >
              Open Live Map View
            </Button>
          </div>
          <div className="flex items-center gap-1.5 bg-surface-50 p-1 rounded-xl border border-midnight-200 shrink-0">
            <button
              type="button"
              onClick={() => setLocationMode('geolocation')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                locationMode === 'geolocation'
                  ? 'bg-teal-600 text-white'
                  : 'text-midnight-700 hover:bg-white'
              }`}
            >
              Live GPS
            </button>
            <button
              type="button"
              onClick={() => {
                stopLiveTracking();
                setLocationMode('manual');
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                locationMode === 'manual'
                  ? 'bg-teal-600 text-white'
                  : 'text-midnight-700 hover:bg-white'
              }`}
            >
              Enter Area / PIN
            </button>
          </div>
        </div>
        </div>

        {/* Specialty & Travel Mode Row */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-semibold text-midnight-700">Travel mode:</span>
            {(
              [
                { id: 'driving', label: 'Car / Drive', icon: Car },
                { id: 'two_wheeler', label: 'Two-Wheeler', icon: Bike },
                { id: 'walking', label: 'Walking', icon: Footprints },
              ] as const
            ).map(mode => {
              const Icon = mode.icon;
              const active = travelMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => {
                    setTravelMode(mode.id);
                    if (discoveryResult) {
                      runNearbyDiscovery({ mode: mode.id });
                    }
                  }}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-teal-600 text-white border-teal-600'
                      : 'bg-white text-midnight-700 border-midnight-200 hover:bg-teal-50'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {mode.label}
                </button>
              );
            })}
          </div>

          <select
            value={selectedSpecialty}
            onChange={e => setSelectedSpecialty(e.target.value)}
            className="rounded-xl border border-midnight-200 py-2 px-3 text-xs font-semibold text-midnight-800 focus:outline-none focus:ring-2 focus:ring-teal-500 bg-white"
          >
            <option value="all">Auto / All Specialties</option>
            <option value="General Physician">General Medicine</option>
            <option value="Cardiologist">Cardiology</option>
            <option value="Dermatologist">Dermatology</option>
            <option value="Dentist">Dentistry</option>
            <option value="Ophthalmologist">Eye / Ophthalmology</option>
            <option value="Orthopedic Specialist">Orthopedics</option>
            <option value="ENT Specialist">ENT</option>
            <option value="Neurologist">Neurology</option>
            <option value="Pediatrician">Pediatrics</option>
            <option value="Gynecologist">Gynecology</option>
          </select>
        </div>

        {/* Location Controls */}
        {locationMode === 'geolocation' ? (
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 p-3.5 rounded-2xl bg-surface-50 border border-midnight-100">
            <div className="flex-1 space-y-1">
              <div className="flex items-center gap-2 text-xs font-bold text-midnight-900">
                <span
                  className={`w-2.5 h-2.5 rounded-full ${
                    isTrackingLocation ? 'bg-emerald-500 animate-pulse' : trackedCoords ? 'bg-teal-500' : 'bg-slate-300'
                  }`}
                />
                {isTrackingLocation
                  ? 'Live Location Tracking Active'
                  : trackedCoords
                  ? 'Location Captured'
                  : 'Location Not Yet Tracked'}
              </div>
              <p className="text-xs text-midnight-600">
                {actualLocationLabel
                  ? `Actual location: ${actualLocationLabel}${trackedCoords?.accuracy ? ` (±${trackedCoords.accuracy}m)` : ''}`
                  : trackedCoords
                  ? `Coordinates: ${trackedCoords.lat.toFixed(4)}, ${trackedCoords.lng.toFixed(4)}`
                  : 'Tap "Track My Location" to automatically find nearby clinics and hospitals.'}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {isTrackingLocation ? (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={stopLiveTracking}
                >
                  Stop Tracking
                </Button>
              ) : null}
              <Button
                size="sm"
                variant="primary"
                onClick={trackedCoords && !isDiscovering ? () => runNearbyDiscovery({ source: 'geolocation' }) : startLiveLocationTracking}
                isLoading={isDiscovering}
                icon={<Navigation className="w-3.5 h-3.5" />}
              >
                {trackedCoords ? 'Search Nearby Again' : 'Track My Location'}
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-2 relative">
            <form
              onSubmit={e => {
                e.preventDefault();
                setLocationSuggestions([]);
                runNearbyDiscovery({ source: 'manual', query: manualQuery });
              }}
              className="flex gap-2"
            >
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-midnight-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={manualQuery}
                  onChange={e => setManualQuery(e.target.value)}
                  placeholder="Enter area, city, or 6-digit PIN code (e.g., Indiranagar 560038)"
                  className="w-full pl-9 pr-3 py-2.5 text-xs bg-surface-50 border border-midnight-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 text-midnight-950"
                />
              </div>
              <Button
                type="submit"
                size="sm"
                variant="primary"
                isLoading={isDiscovering}
                disabled={!manualQuery.trim()}
              >
                Find Clinics
              </Button>
            </form>

            {(isSuggestingLocations || locationSuggestions.length > 0) && (
              <div className="bg-white border border-midnight-200 rounded-xl shadow-md divide-y divide-midnight-100 max-h-44 overflow-y-auto">
                {isSuggestingLocations && (
                  <div className="px-3 py-2 text-xs text-midnight-500 flex items-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" /> Searching areas...
                  </div>
                )}
                {locationSuggestions.map((s, idx) => (
                  <button
                    key={`${s.label}-${idx}`}
                    type="button"
                    onClick={() => {
                      setManualQuery(s.label);
                      setLocationSuggestions([]);
                      runNearbyDiscovery({ source: 'manual', query: s.label });
                    }}
                    className="w-full text-left px-3 py-2 hover:bg-teal-50 text-xs text-midnight-800 flex items-start gap-2"
                  >
                    <MapPin className="w-3.5 h-3.5 text-teal-600 shrink-0 mt-0.5" />
                    <span>{s.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {discoveryError && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span>{discoveryError}</span>
          </div>
        )}

        {/* Discovered Nearby Clinics & Hospitals Results */}
        {discoveryResult && (
          <div className="space-y-4 pt-2 border-t border-midnight-100">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-teal-50 text-teal-800 border border-teal-200 text-xs font-bold">
                  <Building2 className="w-3.5 h-3.5" />
                  {discoveryResult.specialty} • {discoveryResult.clinics.length} found
                </span>
                {discoveryResult.expandedSearch && discoveryResult.searchRadiusKm && (
                  <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-xs font-semibold">
                    Extended search radius: {discoveryResult.searchRadiusKm} km
                  </span>
                )}
                {discoveryResult.fallbackUsed && (
                  <span className="px-2.5 py-1 rounded-full bg-ocean-50 text-ocean-800 border border-ocean-200 text-xs font-semibold">
                    Includes actual-location hospitals & available online doctors
                  </span>
                )}
              </div>
              <span className="text-[11px] text-midnight-500">
                Near {discoveryResult.location.label}
              </span>
            </div>

            {discoveryResult.warnings.length > 0 && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs space-y-1">
                {discoveryResult.warnings.map((w, i) => (
                  <div key={i} className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            )}

            {discoveryResult.clinics.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {discoveryResult.clinics.map(clinic => {
                  const recBadge =
                    discoveryResult.recommendations.bestOverall.clinic?.id === clinic.id
                      ? { label: 'Best Overall', cls: 'bg-teal-50 text-teal-800 border-teal-200', reasons: discoveryResult.recommendations.bestOverall.reasons }
                      : discoveryResult.recommendations.nearest.clinic?.id === clinic.id
                      ? { label: 'Nearest', cls: 'bg-ocean-50 text-ocean-800 border-ocean-200', reasons: discoveryResult.recommendations.nearest.reasons }
                      : discoveryResult.recommendations.mostAffordable.clinic?.id === clinic.id
                      ? { label: 'Most Affordable', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200', reasons: discoveryResult.recommendations.mostAffordable.reasons }
                      : undefined;

                  return (
                    <ClinicResultCard
                      key={clinic.id}
                      clinic={clinic}
                      highlightLabel={recBadge?.label}
                      highlightBadgeCls={recBadge?.cls}
                      reasons={recBadge?.reasons}
                      onBook={c => setSelectedDiscoveredClinic(c)}
                    />
                  );
                })}
              </div>
            )}
          </div>
        )}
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
                    autoShiftedDateRef.current = null;
                    setSlotShiftNotice(null);
                    setSelectedDate(todayStr);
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
                    min={todayStr}
                    value={selectedDate}
                    onChange={e => {
                      autoShiftedDateRef.current = null;
                      setSlotShiftNotice(null);
                      setSelectedDate(e.target.value);
                    }}
                    className="w-full rounded-xl border border-midnight-200 p-2.5 text-xs text-midnight-950 focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-midnight-900 mb-1.5">Available Time Slots</label>
                  {slotShiftNotice && (
                    <div className="mb-2 p-2.5 rounded-xl bg-teal-50 border border-teal-200 text-teal-900 text-xs">
                      {slotShiftNotice}
                    </div>
                  )}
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

      {/* Discovery Clinic / Hospital Appointment Booking Modal */}
      <DiscoveryBookingModal
        clinic={selectedDiscoveredClinic}
        defaultSymptoms={symptoms}
        onClose={() => setSelectedDiscoveredClinic(null)}
        onBookingConfirmed={() => {
          window.dispatchEvent(new Event('medimate:notifications-refresh'));
        }}
      />
    </div>
  );
};

