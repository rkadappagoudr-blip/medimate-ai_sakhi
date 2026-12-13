import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Bike,
  Building2,
  Calendar,
  Car,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Footprints,
  IndianRupee,
  Loader2,
  MapPin,
  Navigation,
  Phone,
  Search,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  X,
} from 'lucide-react';
import { Modal } from '../ui/Modal';
import { api } from '../../services/api';
import { useAuth } from '../../contexts/AuthContext';
import type {
  ClinicRecommendation,
  DiscoveredClinic,
  DiscoverySearchResult,
  LocationSuggestion,
  TravelMode,
} from '../../../../shared/types';

type SakhiUiLanguage = 'en' | 'kn';

function localized(language: SakhiUiLanguage, english: string, kannada: string): string {
  return language === 'kn' ? kannada : english;
}

function specialtyLabel(specialty: string, language: SakhiUiLanguage): string {
  if (language !== 'kn') return specialty;
  const labels: Record<string, string> = {
    'General Physician': 'ಸಾಮಾನ್ಯ ವೈದ್ಯರು',
    Cardiologist: 'ಹೃದ್ರೋಗ ತಜ್ಞರು',
    Dermatologist: 'ಚರ್ಮರೋಗ ತಜ್ಞರು',
    Neurologist: 'ನರವೈದ್ಯರು',
    'General Surgeon': 'ಸಾಮಾನ್ಯ ಶಸ್ತ್ರಚಿಕಿತ್ಸಕರು',
    'Orthopedic Specialist': 'ಮೂಳೆ-ಸಂಧಿ ತಜ್ಞರು',
    Pediatrician: 'ಮಕ್ಕಳ ತಜ್ಞರು',
    Gynecologist: 'ಸ್ತ್ರೀರೋಗ ತಜ್ಞರು',
    'ENT Specialist': 'ಕಿವಿ-ಮೂಗು-ಗಂಟಲು ತಜ್ಞರು',
    Ophthalmologist: 'ಕಣ್ಣಿನ ತಜ್ಞರು',
    Dentist: 'ದಂತ ವೈದ್ಯರು',
    Gastroenterologist: 'ಜೀರ್ಣಾಂಗ ತಜ್ಞರು',
    'Mental Health Professional': 'ಮಾನಸಿಕ ಆರೋಗ್ಯ ತಜ್ಞರು',
  };
  return labels[specialty] || specialty;
}

// ============================================
// 1. Location Acquisition Card (Option A / B)
// ============================================

interface LocationAcquisitionCardProps {
  specialty?: string;
  symptoms?: string;
  language?: SakhiUiLanguage;
  isLoading: boolean;
  error: string | null;
  onUseGeolocation: (travelMode?: TravelMode) => Promise<void>;
  onSubmitManualLocation: (query: string, travelMode?: TravelMode) => Promise<void>;
  onDismiss: () => void;
}

export const LocationAcquisitionCard: React.FC<LocationAcquisitionCardProps> = ({
  specialty,
  symptoms,
  language = 'en',
  isLoading,
  error,
  onUseGeolocation,
  onSubmitManualLocation,
  onDismiss,
}) => {
  const [manualQuery, setManualQuery] = useState('');
  const [suggestions, setSuggestions] = useState<LocationSuggestion[]>([]);
  const [isSuggesting, setIsSuggesting] = useState(false);
  const [suggestionError, setSuggestionError] = useState<string | null>(null);
  const [travelMode, setTravelMode] = useState<TravelMode>('driving');

  useEffect(() => {
    const trimmed = manualQuery.trim();
    if (trimmed.length < 3) {
      setSuggestions([]);
      setSuggestionError(null);
      return;
    }

    const timer = setTimeout(async () => {
      setIsSuggesting(true);
      setSuggestionError(null);
      try {
        const res = await api.suggestLocations(trimmed);
        if (res.success && Array.isArray(res.data)) {
          setSuggestions(res.data);
        } else {
          setSuggestions([]);
          setSuggestionError(
            localized(language, 'Location suggestions are temporarily unavailable.', 'ಸ್ಥಳದ ಸಲಹೆಗಳು ತಾತ್ಕಾಲಿಕವಾಗಿ ಲಭ್ಯವಿಲ್ಲ.')
          );
        }
      } catch {
        setSuggestions([]);
        setSuggestionError(
          localized(language, 'Could not load location suggestions. Enter your location manually.', 'ಸ್ಥಳದ ಸಲಹೆಗಳನ್ನು ಪಡೆಯಲಾಗಲಿಲ್ಲ. ಸ್ಥಳವನ್ನು ಕೈಯಾರೆ ನಮೂದಿಸಿ.')
        );
      } finally {
        setIsSuggesting(false);
      }
    }, 320);

    return () => clearTimeout(timer);
  }, [language, manualQuery]);

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualQuery.trim() || isLoading) return;
    setSuggestions([]);
    await onSubmitManualLocation(manualQuery.trim(), travelMode);
  };

  return (
    <div className="bg-white border border-teal-200 rounded-2xl p-3.5 shadow-sm space-y-3 text-xs">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-teal-50 text-teal-600 flex items-center justify-center shrink-0">
            <MapPin className="w-4 h-4" />
          </div>
          <div>
            <p className="font-bold text-midnight-950 text-[13px]">
              {language === 'kn'
                ? `${specialtyLabel(specialty || 'General Physician', language)} ಹುಡುಕಲು ಸ್ಥಳ ಆಯ್ಕೆಮಾಡಿ`
                : `Choose Location for ${specialty || 'Doctor'} Search`}
            </p>
            <p className="text-[11px] text-midnight-600">
              {symptoms
                ? `${localized(language, 'For', 'ಕಾರಣ')}: ${symptoms}`
                : localized(
                    language,
                    'Your location is only used after your explicit choice.',
                    'ನೀವು ಅನುಮತಿ ನೀಡಿದ ನಂತರ ಮಾತ್ರ ನಿಮ್ಮ ಸ್ಥಳವನ್ನು ಬಳಸಲಾಗುತ್ತದೆ.'
                  )}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          className="p-1 text-midnight-400 hover:text-midnight-700 rounded-lg"
          aria-label="Close location picker"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Preferred travel mode before search */}
      <div className="flex items-center gap-1.5 flex-wrap">
        <span className="text-[11px] font-medium text-midnight-600 mr-1">
          {localized(language, 'Travel mode:', 'ಪ್ರಯಾಣ ವಿಧಾನ:')}
        </span>
        {(
          [
            { id: 'driving', label: localized(language, 'Car / Drive', 'ಕಾರು'), icon: Car },
            { id: 'two_wheeler', label: localized(language, 'Two-Wheeler', 'ದ್ವಿಚಕ್ರ ವಾಹನ'), icon: Bike },
            { id: 'walking', label: localized(language, 'Walking', 'ನಡಿಗೆ'), icon: Footprints },
          ] as const
        ).map((m) => {
          const Icon = m.icon;
          const active = travelMode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => setTravelMode(m.id)}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-medium transition-colors ${
                active
                  ? 'bg-teal-600 text-white border-teal-600'
                  : 'bg-surface-50 text-midnight-700 border-midnight-200 hover:bg-teal-50'
              }`}
            >
              <Icon className="w-3 h-3" />
              {m.label}
            </button>
          );
        })}
      </div>

      {/* Option A: Current GPS Location */}
      <button
        type="button"
        disabled={isLoading}
        onClick={() => onUseGeolocation(travelMode)}
        className="w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white font-semibold transition-colors shadow-sm"
      >
        {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Navigation className="w-4 h-4" />}
        {localized(language, 'Use Current Device Location', 'ಪ್ರಸ್ತುತ ಸಾಧನದ ಸ್ಥಳ ಬಳಸಿ')}
      </button>

      <div className="relative flex items-center">
        <div className="flex-grow border-t border-midnight-100" />
        <span className="px-2 text-[10px] uppercase tracking-wider text-midnight-400 font-semibold">
          {localized(language, 'Or enter manually', 'ಅಥವಾ ಸ್ಥಳವನ್ನು ಕೈಯಾರೆ ನಮೂದಿಸಿ')}
        </span>
        <div className="flex-grow border-t border-midnight-100" />
      </div>

      {/* Option B: Manual Area / City / PIN code */}
      <form onSubmit={handleManualSubmit} className="space-y-1.5 relative">
        <div className="flex gap-1.5">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-midnight-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={manualQuery}
              onChange={(e) => setManualQuery(e.target.value)}
              placeholder={localized(
                language,
                'Area, city, PIN code (e.g., Indiranagar 560038)',
                'ಪ್ರದೇಶ, ನಗರ ಅಥವಾ ಪಿನ್ ಕೋಡ್ (ಉದಾ: ಇಂದಿರಾನಗರ 560038)'
              )}
              className="w-full pl-8 pr-3 py-2 text-xs bg-surface-50 border border-midnight-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 text-midnight-950"
            />
          </div>
          <button
            type="submit"
            disabled={isLoading || !manualQuery.trim()}
            className="px-3 py-2 rounded-xl bg-ocean-600 hover:bg-ocean-700 disabled:opacity-50 text-white font-semibold shrink-0"
          >
            {localized(language, 'Find', 'ಹುಡುಕಿ')}
          </button>
        </div>

        {(isSuggesting || suggestions.length > 0) && (
          <div className="bg-white border border-midnight-200 rounded-xl shadow-md divide-y divide-midnight-100 max-h-40 overflow-y-auto">
            {isSuggesting && (
              <div className="px-3 py-2 text-[11px] text-midnight-500 flex items-center gap-1.5">
                <Loader2 className="w-3 h-3 animate-spin" /> {localized(language, 'Searching areas...', 'ಪ್ರದೇಶಗಳನ್ನು ಹುಡುಕಲಾಗುತ್ತಿದೆ...')}
              </div>
            )}
            {suggestions.map((s, idx) => (
              <button
                key={`${s.label}-${idx}`}
                type="button"
                onClick={() => {
                  setManualQuery(s.label);
                  setSuggestions([]);
                  onSubmitManualLocation(s.label, travelMode);
                }}
                className="w-full text-left px-3 py-2 hover:bg-teal-50 text-[11px] text-midnight-800 flex items-start gap-1.5"
              >
                <MapPin className="w-3.5 h-3.5 text-teal-600 shrink-0 mt-0.5" />
                <span className="line-clamp-2">{s.label}</span>
              </button>
            ))}
          </div>
        )}
        {suggestionError && <p className="text-[11px] text-amber-800" role="status">{suggestionError}</p>}
      </form>

      {error && (
        <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] flex items-start gap-2">
          <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
};

// ============================================
// 2. Clinic Status Helpers
// ============================================

function getOpenStatusBadge(status: DiscoveredClinic['clinicOpenStatus'], language: SakhiUiLanguage) {
  if (status === 'open') {
    return {
      label: localized(language, 'Clinic Open', 'ಕ್ಲಿನಿಕ್ ತೆರೆದಿದೆ'),
      cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    };
  }
  if (status === 'closed') {
    return {
      label: localized(language, 'Clinic Closed', 'ಕ್ಲಿನಿಕ್ ಮುಚ್ಚಿದೆ'),
      cls: 'bg-rose-50 text-rose-700 border-rose-200',
    };
  }
  return {
    label: localized(language, 'Hours Unverified', 'ಸಮಯ ಪರಿಶೀಲಿಸಿಲ್ಲ'),
    cls: 'bg-slate-100 text-slate-700 border-slate-200',
  };
}

function getDoctorStatusBadge(status: DiscoveredClinic['doctorAvailabilityStatus'], language: SakhiUiLanguage) {
  if (status === 'available') {
    return {
      label: localized(language, 'Doctor Available', 'ವೈದ್ಯರು ಲಭ್ಯವಿದ್ದಾರೆ'),
      cls: 'bg-teal-50 text-teal-700 border-teal-200',
    };
  }
  if (status === 'unavailable') {
    return {
      label: localized(language, 'Doctor Unavailable', 'ವೈದ್ಯರು ಲಭ್ಯವಿಲ್ಲ'),
      cls: 'bg-amber-50 text-amber-800 border-amber-200',
    };
  }
  return {
    label: localized(language, 'Doctor Availability Unverified', 'ವೈದ್ಯರ ಲಭ್ಯತೆ ಪರಿಶೀಲಿಸಿಲ್ಲ'),
    cls: 'bg-slate-100 text-slate-600 border-slate-200',
  };
}

function getSlotStatusBadge(clinic: DiscoveredClinic, language: SakhiUiLanguage) {
  if (clinic.appointmentSlotStatus === 'slots_available') {
    return {
      label: clinic.nextAvailableSlot
        ? language === 'kn'
          ? `${clinic.availableSlotsCount ?? ''} ಸಮಯಗಳು • ಮುಂದಿನದು ${clinic.nextAvailableSlot}`
          : `${clinic.availableSlotsCount ?? ''} Slots • Next ${clinic.nextAvailableSlot}`
        : language === 'kn'
          ? `${clinic.availableSlotsCount ?? 'ಲೈವ್'} ಸಮಯಗಳು ಲಭ್ಯ`
          : `${clinic.availableSlotsCount ?? 'Live'} Slots Available`,
      cls: 'bg-ocean-50 text-ocean-700 border-ocean-200',
    };
  }
  if (clinic.appointmentSlotStatus === 'no_slots') {
    return {
      label: localized(language, 'No Online Slots Today', 'ಇಂದು ಆನ್‌ಲೈನ್ ಸಮಯಗಳಿಲ್ಲ'),
      cls: 'bg-amber-50 text-amber-800 border-amber-200',
    };
  }
  return {
    label: localized(language, 'External Contact Booking', 'ಕ್ಲಿನಿಕ್ ಅನ್ನು ನೇರವಾಗಿ ಸಂಪರ್ಕಿಸಿ'),
    cls: 'bg-slate-100 text-slate-700 border-slate-200',
  };
}

function formatTravelModeLabel(mode: TravelMode, language: SakhiUiLanguage): string {
  if (mode === 'walking') return localized(language, 'walking', 'ನಡಿಗೆ');
  if (mode === 'two_wheeler') return localized(language, 'two-wheeler', 'ದ್ವಿಚಕ್ರ ವಾಹನ');
  return localized(language, 'car', 'ಕಾರು');
}

// ============================================
// 3. Individual Clinic Card
// ============================================

interface ClinicCardProps {
  clinic: DiscoveredClinic;
  highlightLabel?: string;
  highlightBadgeCls?: string;
  reasons?: string[];
  language?: SakhiUiLanguage;
  onBook: (clinic: DiscoveredClinic) => void;
}

export const ClinicResultCard: React.FC<ClinicCardProps> = ({
  clinic,
  highlightLabel,
  highlightBadgeCls,
  reasons,
  language = 'en',
  onBook,
}) => {
  const openBadge = getOpenStatusBadge(clinic.clinicOpenStatus, language);
  const doctorBadge = getDoctorStatusBadge(clinic.doctorAvailabilityStatus, language);
  const slotBadge = getSlotStatusBadge(clinic, language);

  return (
    <div className="bg-white border border-midnight-200 rounded-2xl p-3 shadow-sm space-y-2.5 text-xs">
      {highlightLabel && (
        <div className="flex items-center justify-between gap-2">
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
              highlightBadgeCls || 'bg-teal-50 text-teal-800 border-teal-200'
            }`}
          >
            <Award className="w-3 h-3" />
            {highlightLabel}
          </span>
          <span className="text-[10px] text-midnight-500">
            {clinic.providerSource === 'medimate_verified'
              ? localized(language, 'MediMate Verified', 'MediMate ಪರಿಶೀಲಿತ')
              : clinic.providerSource === 'google_places'
              ? 'Google Places'
              : 'OpenStreetMap'}
          </span>
        </div>
      )}

      {/* Header row */}
      <div className="flex items-start gap-2.5">
        {clinic.imageUrl ? (
          <img
            src={clinic.imageUrl}
            alt={clinic.name}
            className="w-12 h-12 rounded-xl object-cover border border-midnight-100 shrink-0"
          />
        ) : (
          <div className="w-11 h-11 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0 border border-teal-100">
            <Building2 className="w-5 h-5" />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <h4 className="font-bold text-midnight-950 text-[13px] leading-snug">{clinic.name}</h4>
          {typeof clinic.rating === 'number' && (
            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 rounded-full px-1.5 py-0.5 mt-0.5">
              ★ {clinic.rating.toFixed(1)}
              {typeof clinic.userRatingCount === 'number' ? ` (${clinic.userRatingCount})` : ''}
            </span>
          )}
          <p className="text-[11px] text-teal-700 font-semibold flex items-center gap-1 mt-0.5">
            <Stethoscope className="w-3 h-3 shrink-0" />
            {clinic.doctorName
              ? `${clinic.doctorName} • ${specialtyLabel(clinic.specialization, language)}`
              : `${specialtyLabel(clinic.specialization, language)} (${localized(language, 'Doctor unverified', 'ವೈದ್ಯರ ವಿವರ ಪರಿಶೀಲಿಸಿಲ್ಲ')})`}
          </p>
          {clinic.doctorCredentialsVerified && (
            <span className="inline-flex items-center gap-1 text-[10px] text-emerald-700 font-medium mt-0.5">
              <ShieldCheck className="w-3 h-3" /> {localized(language, 'Verified Credentials', 'ಪರಿಶೀಲಿತ ಅರ್ಹತೆ')}
              {clinic.doctorExperienceYears
                ? ` • ${clinic.doctorExperienceYears} ${localized(language, 'yrs exp', 'ವರ್ಷ ಅನುಭವ')}`
                : ''}
            </span>
          )}
        </div>
      </div>

      {/* Why selected */}
      {reasons && reasons.length > 0 && (
        <ul className="bg-surface-50 border border-midnight-100 rounded-xl px-2.5 py-2 space-y-0.5 text-[11px] text-midnight-700">
          {reasons.map((reason, idx) => (
            <li key={idx} className="flex items-start gap-1.5">
              <Sparkles className="w-3 h-3 text-teal-600 shrink-0 mt-0.5" />
              <span>{reason}</span>
            </li>
          ))}
        </ul>
      )}

      {/* Strictly separated availability indicators */}
      <div className="flex flex-wrap gap-1">
        <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${openBadge.cls}`}>
          {openBadge.label}
        </span>
        <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${doctorBadge.cls}`}>
          {doctorBadge.label}
        </span>
        <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${slotBadge.cls}`}>
          {slotBadge.label}
        </span>
      </div>

      {/* Fee, Distance, Hours, Address */}
      <div className="grid grid-cols-2 gap-2 bg-surface-50 rounded-xl p-2 border border-midnight-100">
        <div>
          <span className="text-[10px] text-midnight-500 block">
            {localized(language, 'Consultation Fee', 'ಸಮಾಲೋಚನಾ ಶುಲ್ಕ')}
          </span>
          <span className="font-bold text-midnight-950 flex items-center gap-0.5 text-[12px]">
            <IndianRupee className="w-3 h-3 text-teal-700 shrink-0" />
            {clinic.feeStatus === 'verified' && clinic.consultationFee !== null
              ? `₹${clinic.consultationFee}`
              : language === 'kn' && clinic.feeStatus !== 'verified'
                ? 'ಶುಲ್ಕದ ಮಾಹಿತಿ ಲಭ್ಯವಿಲ್ಲ'
                : clinic.feeDisplay}
          </span>
          <span className="text-[10px] text-midnight-500 block leading-tight mt-0.5">
            {language === 'kn' && clinic.feeStatus !== 'verified'
              ? 'ಶುಲ್ಕವನ್ನು ಕ್ಲಿನಿಕ್‌ನಲ್ಲಿ ಪರಿಶೀಲಿಸಿ.'
              : clinic.additionalChargesNote}
          </span>
        </div>
        <div>
          <span className="text-[10px] text-midnight-500 block">
            {localized(language, 'Road Travel', 'ರಸ್ತೆ ಪ್ರಯಾಣ')} ({formatTravelModeLabel(clinic.travelMode, language)})
          </span>
          <span className="font-bold text-midnight-950 text-[12px] block">
            {clinic.distanceStatus === 'verified' && clinic.distanceKm !== null
              ? `${clinic.distanceKm} km${
                  clinic.durationMinutes !== null ? ` • ~${clinic.durationMinutes} min` : ''
                }`
              : localized(language, 'Road distance unavailable', 'ರಸ್ತೆ ದೂರ ಲಭ್ಯವಿಲ್ಲ')}
          </span>
          {clinic.operatingHoursText && (
            <span className="text-[10px] text-midnight-600 flex items-center gap-1 mt-0.5">
              <Clock className="w-2.5 h-2.5 shrink-0" />
              <span className="truncate">{clinic.operatingHoursText}</span>
            </span>
          )}
        </div>
      </div>

      <p className="text-[11px] text-midnight-600 flex items-start gap-1.5">
        <MapPin className="w-3.5 h-3.5 text-midnight-400 shrink-0 mt-0.5" />
        <span>{clinic.address}</span>
      </p>

      {clinic.phone && (
        <p className="text-[11px] text-midnight-700 flex items-center gap-1.5">
          <Phone className="w-3.5 h-3.5 text-teal-600 shrink-0" />
          <span>{clinic.phone}</span>
        </p>
      )}

      {/* Actions */}
      <div className="flex items-center gap-2 pt-1">
        <a
          href={clinic.directionsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-xl border border-midnight-200 hover:bg-midnight-50 text-midnight-800 font-semibold text-[11px] transition-colors"
        >
          <Navigation className="w-3.5 h-3.5 text-ocean-600" />
          {localized(language, 'Directions', 'ದಾರಿ')}
        </a>
        <button
          type="button"
          onClick={() => onBook(clinic)}
          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-semibold text-[11px] transition-colors shadow-sm"
        >
          <Calendar className="w-3.5 h-3.5" />
          {clinic.bookingMode === 'medimate_live'
            ? localized(language, 'Book Appointment', 'ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಬುಕ್ ಮಾಡಿ')
            : localized(language, 'Contact & Book', 'ಸಂಪರ್ಕಿಸಿ ಬುಕ್ ಮಾಡಿ')}
        </button>
      </div>
    </div>
  );
};

// ============================================
// 4. Highlighted Comparison & Recommendations View
// ============================================

interface ClinicComparisonViewProps {
  result: DiscoverySearchResult;
  isLoading: boolean;
  language?: SakhiUiLanguage;
  onChangeTravelMode: (mode: TravelMode) => Promise<void>;
  onSelectBooking: (clinic: DiscoveredClinic) => void;
  onChangeLocation: () => void;
}

export const ClinicComparisonView: React.FC<ClinicComparisonViewProps> = ({
  result,
  isLoading,
  language = 'en',
  onChangeTravelMode,
  onSelectBooking,
  onChangeLocation,
}) => {
  const [showAllClinics, setShowAllClinics] = useState(false);

  const recEntries: Array<{
    key: string;
    rec: ClinicRecommendation;
    badgeCls: string;
  }> = [
    {
      key: 'best',
      rec: result.recommendations.bestOverall,
      badgeCls: 'bg-teal-50 text-teal-800 border-teal-200',
    },
    {
      key: 'affordable',
      rec: result.recommendations.mostAffordable,
      badgeCls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    },
    {
      key: 'nearest',
      rec: result.recommendations.nearest,
      badgeCls: 'bg-ocean-50 text-ocean-800 border-ocean-200',
    },
  ];

  const highlightedIds = new Set(
    recEntries.map((r) => r.rec.clinic?.id).filter((id): id is string => Boolean(id))
  );
  const additionalClinics = result.clinics.filter((c) => !highlightedIds.has(c.id));

  return (
    <div className="space-y-3 text-xs">
      {/* Header & Travel Mode Switcher */}
      <div className="bg-gradient-to-br from-teal-50 to-ocean-50 border border-teal-200 rounded-2xl p-3 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[10px] font-bold uppercase tracking-wider text-teal-700">
                {localized(language, 'Smart Doctor Finder', 'ಸ್ಮಾರ್ಟ್ ವೈದ್ಯರ ಹುಡುಕಾಟ')} • {specialtyLabel(result.specialty, language)}
              </span>
              {result.expandedSearch && result.searchRadiusKm && (
                <span className="px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-semibold">
                  {localized(language, `${result.searchRadiusKm} km ವರೆಗೆ ವಿಸ್ತರಿಸಲಾಗಿದೆ`, `${result.searchRadiusKm} ಕಿ.ಮೀ.ವರೆಗೆ ವಿಸ್ತರಿಸಲಾಗಿದೆ`)}
                </span>
              )}
            </div>
            <p className="text-[11px] text-midnight-800 font-medium mt-0.5">
              {localized(language, 'Near', 'ಸ್ಥಳ')}: {result.location.label}
            </p>
          </div>
          <button
            type="button"
            onClick={onChangeLocation}
            className="px-2 py-1 rounded-lg bg-white border border-teal-200 text-[10px] font-semibold text-teal-700 hover:bg-teal-50 shrink-0"
          >
            {localized(language, 'Change Location', 'ಸ್ಥಳ ಬದಲಿಸಿ')}
          </button>
        </div>

        <p className="text-[10px] text-midnight-600 leading-relaxed">
          {language === 'kn'
            ? 'ಇದು ವೈದ್ಯರನ್ನು ಹುಡುಕಲು ನೀಡುವ ಪ್ರಾಥಮಿಕ ಮಾರ್ಗದರ್ಶನ ಮಾತ್ರ; ರೋಗನಿರ್ಣಯವಲ್ಲ. ನಿಮ್ಮ ಲಕ್ಷಣಗಳನ್ನು ವೈದ್ಯರು ಮೌಲ್ಯಮಾಪನ ಮಾಡುತ್ತಾರೆ.'
            : result.specialtyDisclaimer}
        </p>

        <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
          {(
            [
              { id: 'driving', label: localized(language, 'Drive', 'ಕಾರು'), icon: Car },
              { id: 'two_wheeler', label: localized(language, 'Two-Wheeler', 'ದ್ವಿಚಕ್ರ ವಾಹನ'), icon: Bike },
              { id: 'walking', label: localized(language, 'Walk', 'ನಡಿಗೆ'), icon: Footprints },
            ] as const
          ).map((mode) => {
            const Icon = mode.icon;
            const active = result.travelMode === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                disabled={isLoading}
                onClick={() => onChangeTravelMode(mode.id)}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[10px] font-semibold transition-colors ${
                  active
                    ? 'bg-teal-600 text-white border-teal-600'
                    : 'bg-white text-midnight-700 border-midnight-200 hover:bg-teal-50'
                }`}
              >
                <Icon className="w-3 h-3" />
                {mode.label}
              </button>
            );
          })}
          {isLoading && <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-600 ml-1" />}
        </div>
      </div>

      {/* Warnings */}
      {result.warnings.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-2.5 space-y-1 text-[11px] text-amber-900">
          {result.warnings.map((w, i) => (
            <div key={i} className="flex items-start gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
              <span>
                {language === 'kn' && /fees are unavailable|fee could not be verified/i.test(w)
                  ? 'ಈ ಕ್ಲಿನಿಕ್‌ಗಳ ಶುಲ್ಕವನ್ನು ಆನ್‌ಲೈನ್‌ನಲ್ಲಿ ಪರಿಶೀಲಿಸಲಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಕ್ಲಿನಿಕ್‌ಗೆ ಕರೆ ಮಾಡಿ.'
                  : language === 'kn' && /road routing was unavailable/i.test(w)
                    ? 'ಕೆಲವು ಕ್ಲಿನಿಕ್‌ಗಳಿಗೆ ರಸ್ತೆ ಪ್ರಯಾಣದ ದೂರ ಲಭ್ಯವಿಲ್ಲ. ಹೊರಡುವ ಮೊದಲು ದಾರಿಯನ್ನು ಪರಿಶೀಲಿಸಿ.'
                    : language === 'kn' && /no suitable .* clinics were found/i.test(w)
                      ? 'ಈ ಪ್ರದೇಶದಲ್ಲಿ ಹೊಂದುವ ಕ್ಲಿನಿಕ್‌ಗಳು ಕಂಡುಬಂದಿಲ್ಲ. ಹತ್ತಿರದ ಮತ್ತೊಂದು ಪ್ರದೇಶವನ್ನು ಪ್ರಯತ್ನಿಸಿ.'
                      : w}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* 3 Highlighted Recommendations */}
      {result.clinics.length > 0 && (
        <div className="space-y-2.5">
          {recEntries.map(({ key, rec, badgeCls }) =>
            rec.clinic ? (
              <ClinicResultCard
                key={`${key}-${rec.clinic.id}`}
                clinic={rec.clinic}
                highlightLabel={
                  language === 'kn'
                    ? rec.category === 'best_overall'
                      ? 'ಅತ್ಯುತ್ತಮ ಹೊಂದಾಣಿಕೆ'
                      : rec.category === 'most_affordable'
                        ? 'ಕಡಿಮೆ ಶುಲ್ಕ'
                        : 'ಹತ್ತಿರದ ಆಯ್ಕೆ'
                    : rec.title
                }
                highlightBadgeCls={badgeCls}
                reasons={language === 'kn' ? undefined : rec.reasons}
                language={language}
                onBook={onSelectBooking}
              />
            ) : (
              <div
                key={key}
                className="bg-white border border-dashed border-midnight-200 rounded-2xl p-3 text-[11px] text-midnight-600"
              >
                <span className="font-bold text-midnight-800 block">
                  {language === 'kn'
                    ? rec.category === 'best_overall'
                      ? 'ಅತ್ಯುತ್ತಮ ಹೊಂದಾಣಿಕೆ'
                      : rec.category === 'most_affordable'
                        ? 'ಕಡಿಮೆ ಶುಲ್ಕ'
                        : 'ಹತ್ತಿರದ ಆಯ್ಕೆ'
                    : rec.title}
                </span>
                <span>
                  {language === 'kn'
                    ? rec.category === 'most_affordable'
                      ? 'ಯಾವುದೇ ಶುಲ್ಕವನ್ನು ವಿಶ್ವಾಸಾರ್ಹವಾಗಿ ಪರಿಶೀಲಿಸಲಾಗಿಲ್ಲ.'
                      : 'ಈ ವಿಭಾಗಕ್ಕೆ ಹೊಂದುವ ಕ್ಲಿನಿಕ್ ಸದ್ಯ ಕಂಡುಬಂದಿಲ್ಲ.'
                    : rec.unavailableReason || 'No matching clinic qualified for this category.'}
                </span>
              </div>
            )
          )}
        </div>
      )}

      {/* Expandable additional clinics */}
      {additionalClinics.length > 0 && (
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => setShowAllClinics((prev) => !prev)}
            className="w-full py-2 px-3 rounded-xl bg-white border border-midnight-200 hover:bg-surface-50 text-midnight-800 font-semibold text-[11px] flex items-center justify-center gap-1.5"
          >
            {showAllClinics ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                {localized(language, 'Hide Additional Matching Clinics', 'ಹೆಚ್ಚುವರಿ ಕ್ಲಿನಿಕ್‌ಗಳನ್ನು ಮರೆಮಾಡಿ')} ({additionalClinics.length})
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                {language === 'kn'
                  ? `${additionalClinics.length} ಹೆಚ್ಚುವರಿ ಹೊಂದಾಣಿಕೆಯ ಕ್ಲಿನಿಕ್‌ಗಳನ್ನು ನೋಡಿ`
                  : `View ${additionalClinics.length} More Matching Clinic${additionalClinics.length > 1 ? 's' : ''}`}
              </>
            )}
          </button>

          {showAllClinics && (
            <div className="space-y-2">
              {additionalClinics.map((clinic) => (
                <ClinicResultCard key={clinic.id} clinic={clinic} language={language} onBook={onSelectBooking} />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

// ============================================
// 5. Appointment Booking Modal
// ============================================

interface DiscoveryBookingModalProps {
  clinic: DiscoveredClinic | null;
  defaultSymptoms?: string;
  language?: SakhiUiLanguage;
  onClose: () => void;
  onBookingConfirmed?: (summaryMessage: string) => void;
}

export const DiscoveryBookingModal: React.FC<DiscoveryBookingModalProps> = ({
  clinic,
  defaultSymptoms,
  language = 'en',
  onClose,
  onBookingConfirmed,
}) => {
  const { isAuthenticated, user } = useAuth();
  const todayStr = new Date().toISOString().split('T')[0];

  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [selectedSlot, setSelectedSlot] = useState('');
  const [consultationType, setConsultationType] = useState<'in_person' | 'online'>('in_person');
  const [symptoms, setSymptoms] = useState(defaultSymptoms || '');
  const [consentChecked, setConsentChecked] = useState(false);

  const [slots, setSlots] = useState<Array<{ time: string; available: boolean }>>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [shiftedDateNotice, setShiftedDateNotice] = useState<string | null>(null);
  const autoShiftedToRef = React.useRef<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [confirmedResult, setConfirmedResult] = useState<{
    appointmentId?: string;
    bookingReference?: string;
    message: string;
    date?: string;
    timeSlot?: string;
    directionsUrl?: string;
    pendingDoctorConfirmation: boolean;
  } | null>(null);

  useEffect(() => {
    if (!clinic) return;
    setConfirmedResult(null);
    setBookingError(null);
    setShiftedDateNotice(null);
    autoShiftedToRef.current = null;
    setConsentChecked(false);
    setSymptoms(defaultSymptoms || '');
    setSelectedDate(todayStr);
    setSelectedSlot('');
  }, [clinic?.id]);

  useEffect(() => {
    if (!clinic || clinic.bookingMode !== 'medimate_live' || !clinic.doctorId) {
      setSlots([]);
      return;
    }

    let cancelled = false;
    setLoadingSlots(true);
    setBookingError(null);

    const shouldAutoNext = selectedDate === todayStr;
    api
      .getDiscoverySlots(clinic.doctorId, selectedDate, shouldAutoNext)
      .then((res) => {
        if (cancelled) return;
        const fetchedSlots = res.data?.slots || [];
        if (res.data?.shiftedFromRequestedDate && res.data?.resolvedDate) {
          autoShiftedToRef.current = res.data.resolvedDate;
          setShiftedDateNotice(
            language === 'kn'
              ? `${selectedDate} ರಂದು ಸಮಯಗಳಿಲ್ಲ — ಹತ್ತಿರದ ಲಭ್ಯ ದಿನ ${res.data.resolvedDate} ತೋರಿಸಲಾಗಿದೆ.`
              : `No open slots left on ${selectedDate} — automatically showing earliest available slots for ${res.data.resolvedDate}.`
          );
          setSelectedDate(res.data.resolvedDate);
        } else if (autoShiftedToRef.current !== selectedDate) {
          setShiftedDateNotice(null);
        }
        setSlots(fetchedSlots);
        const firstOpen = fetchedSlots.find((s: any) => s.available);
        setSelectedSlot(firstOpen ? firstOpen.time : '');
      })
      .catch((err: any) => {
        if (!cancelled) {
          setSlots([]);
          setBookingError(
            language === 'kn'
              ? 'ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಸಮಯಗಳನ್ನು ಪಡೆಯಲಾಗಲಿಲ್ಲ. ಬೇರೆ ದಿನಾಂಕ ಪ್ರಯತ್ನಿಸಿ.'
              : err?.message || 'Could not load appointment slots. Please try another date.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingSlots(false);
      });

    return () => {
      cancelled = true;
    };
  }, [clinic, selectedDate]);

  if (!clinic) return null;

  const handleConfirmBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clinic) return;
    setBookingError(null);

    if (!isAuthenticated) {
      setBookingError(
        localized(
          language,
          'Please log in as a patient before submitting an appointment booking.',
          'ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ವಿನಂತಿಸಲು ದಯವಿಟ್ಟು ರೋಗಿಯಾಗಿ ಲಾಗಿನ್ ಆಗಿ.'
        )
      );
      return;
    }

    if (!consentChecked) {
      setBookingError(
        localized(
          language,
          'Please confirm your consent to share your details with this clinic.',
          'ಈ ಕ್ಲಿನಿಕ್‌ನೊಂದಿಗೆ ನಿಮ್ಮ ವಿವರಗಳನ್ನು ಹಂಚಿಕೊಳ್ಳಲು ಒಪ್ಪಿಗೆ ನೀಡಿ.'
        )
      );
      return;
    }

    if (clinic.bookingMode === 'medimate_live' && !selectedSlot) {
      setBookingError(localized(language, 'Please select an available time slot.', 'ದಯವಿಟ್ಟು ಲಭ್ಯವಿರುವ ಸಮಯವನ್ನು ಆಯ್ಕೆಮಾಡಿ.'));
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.bookDiscoveredAppointment({
        clinicId: clinic.id,
        clinicName: clinic.name,
        clinicAddress: clinic.address,
        doctorId: clinic.doctorId,
        bookingMode: clinic.bookingMode,
        date: selectedDate,
        timeSlot: selectedSlot || 'Contact Clinic',
        consultationType,
        symptoms: symptoms.trim() || undefined,
        consentToShareDetails: consentChecked,
        phone: clinic.phone,
        bookingUrl: clinic.bookingUrl || clinic.websiteUrl,
        directionsUrl: clinic.directionsUrl,
      });

      if (!res.success) {
        setBookingError(res.error || 'Booking failed. Please try again.');
        return;
      }

      const data = res.data;
      if (data.booked) {
        const pendingDoctorConfirmation = Boolean(data.appointmentId);
        const localizedMessage =
          language !== 'kn'
            ? data.message
            : pendingDoctorConfirmation
              ? `${clinic.name} ನಲ್ಲಿ ${data.date} ರಂದು ${data.timeSlot} ಸಮಯಕ್ಕೆ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ವಿನಂತಿ ಸಲ್ಲಿಸಲಾಗಿದೆ. ವೈದ್ಯರ ದೃಢೀಕರಣಕ್ಕಾಗಿ ಕಾಯುತ್ತಿದೆ.`
              : `${clinic.name} ನಿಮ್ಮ ${data.date}ರ ${data.timeSlot} ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಅನ್ನು ದೃಢೀಕರಿಸಿದೆ.`;
        setConfirmedResult({
          appointmentId: data.appointmentId,
          bookingReference: data.bookingReference,
          message: localizedMessage,
          date: data.date,
          timeSlot: data.timeSlot,
          directionsUrl: data.directionsUrl,
          pendingDoctorConfirmation,
        });
        if (onBookingConfirmed) {
          onBookingConfirmed(
            pendingDoctorConfirmation
              ? `Appointment request submitted to ${clinic.name} (${clinic.doctorName || clinic.specialization}) for ${data.date} at ${data.timeSlot}. Reference: ${data.bookingReference}. Awaiting doctor confirmation.`
              : `Appointment confirmed at ${clinic.name} (${clinic.doctorName || clinic.specialization}) on ${data.date} at ${data.timeSlot}. Reference: ${data.bookingReference}`
          );
        }
      } else {
        setBookingError(
          language === 'kn' && data.errorCode === 'SLOT_UNAVAILABLE'
            ? 'ಆಯ್ಕೆ ಮಾಡಿದ ಸಮಯ ಈಗ ಲಭ್ಯವಿಲ್ಲ. ದಯವಿಟ್ಟು ಮತ್ತೊಂದು ಸಮಯ ಆಯ್ಕೆಮಾಡಿ.'
            : language === 'kn' && data.errorCode === 'DUPLICATE_BOOKING'
              ? 'ಈ ದಿನ ಮತ್ತು ಸಮಯಕ್ಕೆ ಈಗಾಗಲೇ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಇದೆ.'
              : language === 'kn'
                ? 'ಈ ಕ್ಲಿನಿಕ್‌ನಲ್ಲಿ ಆನ್‌ಲೈನ್ ಬುಕ್ಕಿಂಗ್ ಲಭ್ಯವಿಲ್ಲ. ದಯವಿಟ್ಟು ಕ್ಲಿನಿಕ್ ಅನ್ನು ನೇರವಾಗಿ ಸಂಪರ್ಕಿಸಿ.'
                : data.message || 'Online booking is not supported by this clinic.'
        );
      }
    } catch (err: any) {
      setBookingError(
        language === 'kn'
          ? 'ಬುಕ್ಕಿಂಗ್ ಸೇವೆಯನ್ನು ಸಂಪರ್ಕಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ನಿಮ್ಮ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಬುಕ್ ಆಗಿಲ್ಲ.'
          : err?.message || 'Unable to reach booking server. Your appointment was not booked.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={Boolean(clinic)}
      onClose={onClose}
      title={localized(language, 'Appointment Details & Booking', 'ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ವಿವರಗಳು ಮತ್ತು ಬುಕ್ಕಿಂಗ್')}
    >
      <div className="space-y-4 text-sm">
        {/* Verified Doctor & Clinic Summary */}
        <div className="bg-surface-50 border border-midnight-100 rounded-2xl p-3.5 space-y-1.5">
          <h4 className="font-bold text-midnight-950 text-base">{clinic.name}</h4>
          <p className="text-xs font-semibold text-teal-700">
            {clinic.doctorName
              ? `${clinic.doctorName} • ${specialtyLabel(clinic.specialization, language)}`
              : `${specialtyLabel(clinic.specialization, language)} (${localized(language, 'External Facility', 'ಬಾಹ್ಯ ಆರೋಗ್ಯ ಕೇಂದ್ರ')})`}
          </p>
          <p className="text-xs text-midnight-600 flex items-start gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-midnight-400 shrink-0 mt-0.5" />
            <span>{clinic.address}</span>
          </p>
          <div className="pt-1 flex flex-wrap gap-3 text-xs text-midnight-700">
            <span>
              <strong>{localized(language, 'Fee:', 'ಶುಲ್ಕ:')}</strong>{' '}
              {clinic.feeStatus === 'verified' && clinic.consultationFee !== null
                ? `₹${clinic.consultationFee}`
                : language === 'kn' && clinic.feeStatus !== 'verified'
                  ? 'ಶುಲ್ಕದ ಮಾಹಿತಿ ಲಭ್ಯವಿಲ್ಲ'
                  : clinic.feeDisplay}
            </span>
            <span>•</span>
            <span>
              {language === 'kn' && clinic.feeStatus !== 'verified'
                ? 'ಶುಲ್ಕವನ್ನು ಕ್ಲಿನಿಕ್‌ನಲ್ಲಿ ಪರಿಶೀಲಿಸಿ.'
                : clinic.additionalChargesNote}
            </span>
          </div>
        </div>

        {isAuthenticated && (
          <div className="rounded-xl border border-midnight-100 bg-surface-50 px-3 py-2 text-xs text-midnight-700">
            <strong>{localized(language, 'Patient account:', 'ರೋಗಿಯ ಖಾತೆ:')}</strong>{' '}
            {user?.fullName || localized(language, 'Signed-in patient', 'ಲಾಗಿನ್ ಮಾಡಿದ ರೋಗಿ')}
            {user?.phone ? ` • ${user.phone}` : ''}
          </div>
        )}

        {/* Confirmed State */}
        {confirmedResult ? (
          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 space-y-3">
            <div className="flex items-center gap-2 text-emerald-800 font-bold">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              <span>
                {confirmedResult.pendingDoctorConfirmation
                  ? localized(language, 'Appointment request submitted', 'ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ವಿನಂತಿ ಸಲ್ಲಿಸಲಾಗಿದೆ')
                  : localized(language, 'Appointment Confirmed', 'ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ದೃಢೀಕರಿಸಲಾಗಿದೆ')}
              </span>
            </div>
            <p className="text-xs text-emerald-900">{confirmedResult.message}</p>
            {confirmedResult.pendingDoctorConfirmation && (
              <p className="text-xs text-emerald-900">
                {localized(
                  language,
                  'The request is pending doctor confirmation; this is not yet a confirmed appointment.',
                  'ವೈದ್ಯರ ದೃಢೀಕರಣಕ್ಕಾಗಿ ವಿನಂತಿ ಕಾಯುತ್ತಿದೆ; ಇದು ಇನ್ನೂ ದೃಢೀಕೃತ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಅಲ್ಲ.'
                )}
              </p>
            )}
            {confirmedResult.appointmentId && (
              <div className="bg-white border border-emerald-200 rounded-xl px-3 py-2 text-xs">
                <span className="text-midnight-500">{localized(language, 'Appointment ID:', 'ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಐಡಿ:')}</span>{' '}
                <strong className="text-midnight-950 font-mono">{confirmedResult.appointmentId}</strong>
              </div>
            )}
            {confirmedResult.bookingReference && (
              <div className="bg-white border border-emerald-200 rounded-xl px-3 py-2 text-xs">
                <span className="text-midnight-500">{localized(language, 'Reference ID:', 'ಉಲ್ಲೇಖ ಸಂಖ್ಯೆ:')}</span>{' '}
                <strong className="text-midnight-950 font-mono">{confirmedResult.bookingReference}</strong>
              </div>
            )}
            <div className="flex items-center gap-2 pt-1">
              <a
                href={confirmedResult.directionsUrl || clinic.directionsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-ocean-600 hover:bg-ocean-700 text-white font-semibold text-xs"
              >
                <Navigation className="w-4 h-4" />
                {localized(language, 'Open Directions', 'ದಾರಿ ತೆರೆಯಿರಿ')}
              </a>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl border border-midnight-200 hover:bg-white text-midnight-800 font-semibold text-xs"
              >
                {localized(language, 'Done', 'ಮುಗಿದಿದೆ')}
              </button>
            </div>
          </div>
        ) : clinic.bookingMode === 'external_contact' ? (
          /* Honest external fallback — never falsely claims booked */
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-3 text-xs">
            <p className="font-bold text-amber-950">
              {localized(language, 'Direct Online Booking Not Connected', 'ನೇರ ಆನ್‌ಲೈನ್ ಬುಕ್ಕಿಂಗ್ ಸಂಪರ್ಕಗೊಂಡಿಲ್ಲ')}
            </p>
            <p className="text-amber-900 leading-relaxed">
              {language === 'kn' ? (
                <>
                  ಈ ಆರೋಗ್ಯ ಕೇಂದ್ರಕ್ಕೆ MediMate AI ಮೂಲಕ ನೇರ ಬುಕ್ಕಿಂಗ್ ಸಂಪರ್ಕವಿಲ್ಲ. ಕ್ಲಿನಿಕ್‌ನೊಂದಿಗೆ ನೀವು ನೇರವಾಗಿ ದೃಢೀಕರಿಸುವವರೆಗೆ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ <strong>ಬುಕ್ ಆಗಿರುವುದಿಲ್ಲ</strong>.
                </>
              ) : (
                <>
                  This facility does not expose a live booking integration with MediMate AI. Your appointment
                  is <strong>not booked</strong> until you confirm directly with the clinic.
                </>
              )}
            </p>
            {clinic.phone && (
              <a
                href={`tel:${clinic.phone}`}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-semibold"
              >
                <Phone className="w-4 h-4" />
                {localized(language, 'Call Clinic:', 'ಕ್ಲಿನಿಕ್‌ಗೆ ಕರೆ ಮಾಡಿ:')} {clinic.phone}
              </a>
            )}
            {(clinic.bookingUrl || clinic.websiteUrl) && (
              <a
                href={clinic.bookingUrl || clinic.websiteUrl || '#'}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-white border border-midnight-200 hover:bg-surface-50 text-midnight-900 font-semibold"
              >
                <ExternalLink className="w-4 h-4" />
                {localized(language, 'Visit Official Clinic Website', 'ಕ್ಲಿನಿಕ್‌ನ ಅಧಿಕೃತ ಜಾಲತಾಣ ತೆರೆಯಿರಿ')}
              </a>
            )}
            <a
              href={clinic.directionsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-ocean-600 hover:bg-ocean-700 text-white font-semibold"
            >
              <Navigation className="w-4 h-4" />
              {localized(language, 'Get Directions', 'ದಾರಿ ಪಡೆಯಿರಿ')}
            </a>
          </div>
        ) : (
          /* Live MediMate Booking Form */
          <form onSubmit={handleConfirmBooking} className="space-y-3.5 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-midnight-700 mb-1">
                  {localized(language, 'Preferred Date', 'ಆದ್ಯತೆಯ ದಿನಾಂಕ')}
                </label>
                <input
                  type="date"
                  min={todayStr}
                  value={selectedDate}
                  onChange={(e) => {
                    autoShiftedToRef.current = null;
                    setShiftedDateNotice(null);
                    setSelectedDate(e.target.value);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-midnight-200 bg-white text-midnight-900"
                />
              </div>
              <div>
                <label className="block font-semibold text-midnight-700 mb-1">
                  {localized(language, 'Consultation Mode', 'ಸಮಾಲೋಚನೆಯ ವಿಧಾನ')}
                </label>
                <select
                  value={consultationType}
                  onChange={(e) => setConsultationType(e.target.value as 'in_person' | 'online')}
                  className="w-full px-3 py-2 rounded-xl border border-midnight-200 bg-white text-midnight-900"
                >
                  <option value="in_person">{localized(language, 'In-Person Clinic Visit', 'ಕ್ಲಿನಿಕ್‌ನಲ್ಲಿ ಭೇಟಿ')}</option>
                  <option value="online">{localized(language, 'Online Video Consult', 'ಆನ್‌ಲೈನ್ ವೀಡಿಯೊ ಸಮಾಲೋಚನೆ')}</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block font-semibold text-midnight-700 mb-1.5">
                {localized(language, 'Live Available Time Slots', 'ಈಗ ಲಭ್ಯವಿರುವ ಸಮಯಗಳು')}
              </label>
              {shiftedDateNotice && (
                <div className="mb-2 p-2 rounded-xl bg-teal-50 border border-teal-200 text-teal-900 text-[11px]">
                  {shiftedDateNotice}
                </div>
              )}
              {loadingSlots ? (
                <div className="flex items-center gap-2 text-midnight-500 py-2">
                  <Loader2 className="w-4 h-4 animate-spin" /> {localized(language, 'Checking doctor availability...', 'ವೈದ್ಯರ ಲಭ್ಯತೆ ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ...')}
                </div>
              ) : slots.filter((s) => s.available).length === 0 ? (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900">
                  {localized(language, `No available slots found for ${selectedDate}. Please try another date.`, `${selectedDate} ರಂದು ಸಮಯಗಳಿಲ್ಲ. ಬೇರೆ ದಿನಾಂಕ ಪ್ರಯತ್ನಿಸಿ.`)}
                </div>
              ) : (
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5 max-h-36 overflow-y-auto p-0.5">
                  {slots.map((slot) => (
                    <button
                      key={slot.time}
                      type="button"
                      disabled={!slot.available}
                      onClick={() => setSelectedSlot(slot.time)}
                      className={`py-1.5 px-2 rounded-lg border font-medium text-[11px] transition-colors ${
                        !slot.available
                          ? 'bg-slate-100 text-slate-400 border-slate-200 line-through cursor-not-allowed'
                          : selectedSlot === slot.time
                          ? 'bg-teal-600 text-white border-teal-600'
                          : 'bg-white text-midnight-800 border-midnight-200 hover:border-teal-400'
                      }`}
                    >
                      {slot.time}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div>
              <label className="block font-semibold text-midnight-700 mb-1">
                {localized(language, 'Health Concern / Notes for Doctor', 'ಆರೋಗ್ಯ ಸಮಸ್ಯೆ / ವೈದ್ಯರಿಗೆ ಟಿಪ್ಪಣಿ')}
              </label>
              <textarea
                rows={2}
                value={symptoms}
                onChange={(e) => setSymptoms(e.target.value)}
                placeholder={localized(language, 'Briefly describe symptoms or reason for visit...', 'ಲಕ್ಷಣಗಳು ಅಥವಾ ಭೇಟಿ ಮಾಡುವ ಕಾರಣವನ್ನು ಸಂಕ್ಷಿಪ್ತವಾಗಿ ಬರೆಯಿರಿ...')}
                className="w-full px-3 py-2 rounded-xl border border-midnight-200 bg-white text-midnight-900 resize-none"
              />
            </div>

            <label className="flex items-start gap-2 p-2.5 rounded-xl bg-surface-50 border border-midnight-200 cursor-pointer">
              <input
                type="checkbox"
                checked={consentChecked}
                onChange={(e) => setConsentChecked(e.target.checked)}
                className="mt-0.5 accent-teal-600"
              />
              <span className="text-[11px] text-midnight-700 leading-snug">
                {language === 'kn' ? (
                  <>
                    ನನ್ನ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ವಿವರಗಳು ಮತ್ತು ಆರೋಗ್ಯ ಸಾರಾಂಶವನ್ನು <strong>{clinic.name}</strong> ಜೊತೆಗೆ ಹಂಚಿಕೊಳ್ಳಲು ನಾನು ಒಪ್ಪಿಗೆ ನೀಡುತ್ತೇನೆ.
                  </>
                ) : (
                  <>
                    I explicitly consent to share my appointment details and health summary with{' '}
                    <strong>{clinic.name}</strong> to submit this booking request.
                  </>
                )}
              </span>
            </label>

            {bookingError && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-[11px] flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{bookingError}</span>
              </div>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl border border-midnight-200 hover:bg-surface-50 text-midnight-700 font-semibold"
              >
                {localized(language, 'Cancel', 'ರದ್ದುಮಾಡಿ')}
              </button>
              <button
                type="submit"
                disabled={submitting || !selectedSlot}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white font-semibold"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                {localized(language, 'Submit Appointment Request', 'ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ವಿನಂತಿ ಸಲ್ಲಿಸಿ')}
              </button>
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
};
