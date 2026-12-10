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

// ============================================
// 1. Location Acquisition Card (Option A / B)
// ============================================

interface LocationAcquisitionCardProps {
  specialty?: string;
  symptoms?: string;
  isLoading: boolean;
  error: string | null;
  onUseGeolocation: (travelMode?: TravelMode) => Promise<void>;
  onSubmitManualLocation: (query: string, travelMode?: TravelMode) => Promise<void>;
  onDismiss: () => void;
}

export const LocationAcquisitionCard: React.FC<LocationAcquisitionCardProps> = ({
  specialty,
  symptoms,
  isLoading,
  error,
  onUseGeolocation,
  onSubmitManualLocation,
  onDismiss,
}) => {
  const [manualQuery, setManualQuery] = useState('');
  const [suggestions, setSuggestions] = useState<LocationSuggestion[]>([]);
  const [isSuggesting, setIsSuggesting] = useState(false);
  const [travelMode, setTravelMode] = useState<TravelMode>('driving');

  useEffect(() => {
    const trimmed = manualQuery.trim();
    if (trimmed.length < 3) {
      setSuggestions([]);
      return;
    }

    const timer = setTimeout(async () => {
      setIsSuggesting(true);
      try {
        const res = await api.suggestLocations(trimmed);
        if (res.success && Array.isArray(res.data)) {
          setSuggestions(res.data);
        }
      } catch {
        setSuggestions([]);
      } finally {
        setIsSuggesting(false);
      }
    }, 320);

    return () => clearTimeout(timer);
  }, [manualQuery]);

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
              Choose Location for {specialty || 'Doctor'} Search
            </p>
            <p className="text-[11px] text-midnight-600">
              {symptoms ? `For: ${symptoms}` : 'Your location is only used after your explicit choice.'}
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
        <span className="text-[11px] font-medium text-midnight-600 mr-1">Travel mode:</span>
        {(
          [
            { id: 'driving', label: 'Car / Drive', icon: Car },
            { id: 'two_wheeler', label: 'Two-Wheeler', icon: Bike },
            { id: 'walking', label: 'Walking', icon: Footprints },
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
        Option A: Use Current Device Location
      </button>

      <div className="relative flex items-center">
        <div className="flex-grow border-t border-midnight-100" />
        <span className="px-2 text-[10px] uppercase tracking-wider text-midnight-400 font-semibold">
          Or Option B: Enter Manually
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
              placeholder="Area, city, PIN code (e.g., Indiranagar 560038)"
              className="w-full pl-8 pr-3 py-2 text-xs bg-surface-50 border border-midnight-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 text-midnight-950"
            />
          </div>
          <button
            type="submit"
            disabled={isLoading || !manualQuery.trim()}
            className="px-3 py-2 rounded-xl bg-ocean-600 hover:bg-ocean-700 disabled:opacity-50 text-white font-semibold shrink-0"
          >
            Find
          </button>
        </div>

        {(isSuggesting || suggestions.length > 0) && (
          <div className="bg-white border border-midnight-200 rounded-xl shadow-md divide-y divide-midnight-100 max-h-40 overflow-y-auto">
            {isSuggesting && (
              <div className="px-3 py-2 text-[11px] text-midnight-500 flex items-center gap-1.5">
                <Loader2 className="w-3 h-3 animate-spin" /> Searching areas...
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

function getOpenStatusBadge(status: DiscoveredClinic['clinicOpenStatus']) {
  if (status === 'open') {
    return { label: 'Clinic Open', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
  }
  if (status === 'closed') {
    return { label: 'Clinic Closed', cls: 'bg-rose-50 text-rose-700 border-rose-200' };
  }
  return { label: 'Hours Unverified', cls: 'bg-slate-100 text-slate-700 border-slate-200' };
}

function getDoctorStatusBadge(status: DiscoveredClinic['doctorAvailabilityStatus']) {
  if (status === 'available') {
    return { label: 'Doctor Available', cls: 'bg-teal-50 text-teal-700 border-teal-200' };
  }
  if (status === 'unavailable') {
    return { label: 'Doctor Unavailable', cls: 'bg-amber-50 text-amber-800 border-amber-200' };
  }
  return { label: 'Doctor Availability Unverified', cls: 'bg-slate-100 text-slate-600 border-slate-200' };
}

function getSlotStatusBadge(clinic: DiscoveredClinic) {
  if (clinic.appointmentSlotStatus === 'slots_available') {
    return {
      label: clinic.nextAvailableSlot
        ? `${clinic.availableSlotsCount ?? ''} Slots • Next ${clinic.nextAvailableSlot}`
        : `${clinic.availableSlotsCount ?? 'Live'} Slots Available`,
      cls: 'bg-ocean-50 text-ocean-700 border-ocean-200',
    };
  }
  if (clinic.appointmentSlotStatus === 'no_slots') {
    return { label: 'No Online Slots Today', cls: 'bg-amber-50 text-amber-800 border-amber-200' };
  }
  return { label: 'External Contact Booking', cls: 'bg-slate-100 text-slate-700 border-slate-200' };
}

function formatTravelModeLabel(mode: TravelMode): string {
  if (mode === 'walking') return 'walking';
  if (mode === 'two_wheeler') return 'two-wheeler';
  return 'car';
}

// ============================================
// 3. Individual Clinic Card
// ============================================

interface ClinicCardProps {
  clinic: DiscoveredClinic;
  highlightLabel?: string;
  highlightBadgeCls?: string;
  reasons?: string[];
  onBook: (clinic: DiscoveredClinic) => void;
}

export const ClinicResultCard: React.FC<ClinicCardProps> = ({
  clinic,
  highlightLabel,
  highlightBadgeCls,
  reasons,
  onBook,
}) => {
  const openBadge = getOpenStatusBadge(clinic.clinicOpenStatus);
  const doctorBadge = getDoctorStatusBadge(clinic.doctorAvailabilityStatus);
  const slotBadge = getSlotStatusBadge(clinic);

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
              ? 'MediMate Verified'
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
              ? `${clinic.doctorName} • ${clinic.specialization}`
              : `${clinic.specialization} (Doctor unverified)`}
          </p>
          {clinic.doctorCredentialsVerified && (
            <span className="inline-flex items-center gap-1 text-[10px] text-emerald-700 font-medium mt-0.5">
              <ShieldCheck className="w-3 h-3" /> Verified Credentials
              {clinic.doctorExperienceYears ? ` • ${clinic.doctorExperienceYears} yrs exp` : ''}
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
          <span className="text-[10px] text-midnight-500 block">Consultation Fee</span>
          <span className="font-bold text-midnight-950 flex items-center gap-0.5 text-[12px]">
            <IndianRupee className="w-3 h-3 text-teal-700 shrink-0" />
            {clinic.feeStatus === 'verified' && clinic.consultationFee !== null
              ? `₹${clinic.consultationFee}`
              : clinic.feeDisplay}
          </span>
          <span className="text-[10px] text-midnight-500 block leading-tight mt-0.5">
            {clinic.additionalChargesNote}
          </span>
        </div>
        <div>
          <span className="text-[10px] text-midnight-500 block">Road Travel ({formatTravelModeLabel(clinic.travelMode)})</span>
          <span className="font-bold text-midnight-950 text-[12px] block">
            {clinic.distanceStatus === 'verified' && clinic.distanceKm !== null
              ? `${clinic.distanceKm} km${
                  clinic.durationMinutes !== null ? ` • ~${clinic.durationMinutes} min` : ''
                }`
              : 'Road distance unavailable'}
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
          Directions
        </a>
        <button
          type="button"
          onClick={() => onBook(clinic)}
          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-semibold text-[11px] transition-colors shadow-sm"
        >
          <Calendar className="w-3.5 h-3.5" />
          {clinic.bookingMode === 'medimate_live' ? 'Book Appointment' : 'Contact & Book'}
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
  onChangeTravelMode: (mode: TravelMode) => Promise<void>;
  onSelectBooking: (clinic: DiscoveredClinic) => void;
  onChangeLocation: () => void;
}

export const ClinicComparisonView: React.FC<ClinicComparisonViewProps> = ({
  result,
  isLoading,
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
                Smart Doctor Finder • {result.specialty}
              </span>
              {result.expandedSearch && result.searchRadiusKm && (
                <span className="px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-semibold">
                  Extended to {result.searchRadiusKm} km
                </span>
              )}
            </div>
            <p className="text-[11px] text-midnight-800 font-medium mt-0.5">
              Near {result.location.label}
            </p>
          </div>
          <button
            type="button"
            onClick={onChangeLocation}
            className="px-2 py-1 rounded-lg bg-white border border-teal-200 text-[10px] font-semibold text-teal-700 hover:bg-teal-50 shrink-0"
          >
            Change Location
          </button>
        </div>

        <p className="text-[10px] text-midnight-600 leading-relaxed">{result.specialtyDisclaimer}</p>

        <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
          {(
            [
              { id: 'driving', label: 'Drive', icon: Car },
              { id: 'two_wheeler', label: 'Two-Wheeler', icon: Bike },
              { id: 'walking', label: 'Walk', icon: Footprints },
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
              <span>{w}</span>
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
                highlightLabel={rec.title}
                highlightBadgeCls={badgeCls}
                reasons={rec.reasons}
                onBook={onSelectBooking}
              />
            ) : (
              <div
                key={key}
                className="bg-white border border-dashed border-midnight-200 rounded-2xl p-3 text-[11px] text-midnight-600"
              >
                <span className="font-bold text-midnight-800 block">{rec.title}</span>
                <span>{rec.unavailableReason || 'No matching clinic qualified for this category.'}</span>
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
                Hide Additional Matching Clinics ({additionalClinics.length})
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                View {additionalClinics.length} More Matching Clinic{additionalClinics.length > 1 ? 's' : ''}
              </>
            )}
          </button>

          {showAllClinics && (
            <div className="space-y-2">
              {additionalClinics.map((clinic) => (
                <ClinicResultCard key={clinic.id} clinic={clinic} onBook={onSelectBooking} />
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
  onClose: () => void;
  onBookingConfirmed?: (summaryMessage: string) => void;
}

export const DiscoveryBookingModal: React.FC<DiscoveryBookingModalProps> = ({
  clinic,
  defaultSymptoms,
  onClose,
  onBookingConfirmed,
}) => {
  const { isAuthenticated } = useAuth();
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
    bookingReference?: string;
    message: string;
    date?: string;
    timeSlot?: string;
    directionsUrl?: string;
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
            `No open slots left on ${selectedDate} — automatically showing earliest available slots for ${res.data.resolvedDate}.`
          );
          setSelectedDate(res.data.resolvedDate);
        } else if (autoShiftedToRef.current !== selectedDate) {
          setShiftedDateNotice(null);
        }
        setSlots(fetchedSlots);
        const firstOpen = fetchedSlots.find((s: any) => s.available);
        setSelectedSlot(firstOpen ? firstOpen.time : '');
      })
      .catch(() => {
        if (!cancelled) setSlots([]);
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
      setBookingError('Please log in as a patient before submitting an appointment booking.');
      return;
    }

    if (!consentChecked) {
      setBookingError('Please confirm your consent to share your details with this clinic.');
      return;
    }

    if (clinic.bookingMode === 'medimate_live' && !selectedSlot) {
      setBookingError('Please select an available time slot.');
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
        setConfirmedResult({
          bookingReference: data.bookingReference,
          message: data.message,
          date: data.date,
          timeSlot: data.timeSlot,
          directionsUrl: data.directionsUrl,
        });
        if (onBookingConfirmed) {
          onBookingConfirmed(
            `Appointment confirmed at ${clinic.name} (${clinic.doctorName || clinic.specialization}) on ${data.date} at ${data.timeSlot}. Ref: ${data.bookingReference}`
          );
        }
      } else {
        setBookingError(data.message || 'Online booking is not supported by this clinic.');
      }
    } catch (err: any) {
      setBookingError(err?.message || 'Unable to reach booking server. Your appointment was not booked.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal isOpen={Boolean(clinic)} onClose={onClose} title="Appointment Details & Booking">
      <div className="space-y-4 text-sm">
        {/* Verified Doctor & Clinic Summary */}
        <div className="bg-surface-50 border border-midnight-100 rounded-2xl p-3.5 space-y-1.5">
          <h4 className="font-bold text-midnight-950 text-base">{clinic.name}</h4>
          <p className="text-xs font-semibold text-teal-700">
            {clinic.doctorName
              ? `${clinic.doctorName} • ${clinic.specialization}`
              : `${clinic.specialization} (External Facility)`}
          </p>
          <p className="text-xs text-midnight-600 flex items-start gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-midnight-400 shrink-0 mt-0.5" />
            <span>{clinic.address}</span>
          </p>
          <div className="pt-1 flex flex-wrap gap-3 text-xs text-midnight-700">
            <span>
              <strong>Fee:</strong>{' '}
              {clinic.feeStatus === 'verified' && clinic.consultationFee !== null
                ? `₹${clinic.consultationFee}`
                : clinic.feeDisplay}
            </span>
            <span>•</span>
            <span>{clinic.additionalChargesNote}</span>
          </div>
        </div>

        {/* Confirmed State */}
        {confirmedResult ? (
          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 space-y-3">
            <div className="flex items-center gap-2 text-emerald-800 font-bold">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              <span>Appointment Confirmed</span>
            </div>
            <p className="text-xs text-emerald-900">{confirmedResult.message}</p>
            {confirmedResult.bookingReference && (
              <div className="bg-white border border-emerald-200 rounded-xl px-3 py-2 text-xs">
                <span className="text-midnight-500">Reference ID:</span>{' '}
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
                Open Directions
              </a>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl border border-midnight-200 hover:bg-white text-midnight-800 font-semibold text-xs"
              >
                Done
              </button>
            </div>
          </div>
        ) : clinic.bookingMode === 'external_contact' ? (
          /* Honest external fallback — never falsely claims booked */
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-3 text-xs">
            <p className="font-bold text-amber-950">Direct Online Booking Not Connected</p>
            <p className="text-amber-900 leading-relaxed">
              This facility does not expose a live booking integration with MediMate AI. Your appointment
              is <strong>not booked</strong> until you confirm directly with the clinic.
            </p>
            {clinic.phone && (
              <a
                href={`tel:${clinic.phone}`}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-semibold"
              >
                <Phone className="w-4 h-4" />
                Call Clinic: {clinic.phone}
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
                Visit Official Clinic Website
              </a>
            )}
            <a
              href={clinic.directionsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-ocean-600 hover:bg-ocean-700 text-white font-semibold"
            >
              <Navigation className="w-4 h-4" />
              Get Directions
            </a>
          </div>
        ) : (
          /* Live MediMate Booking Form */
          <form onSubmit={handleConfirmBooking} className="space-y-3.5 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-midnight-700 mb-1">Preferred Date</label>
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
                <label className="block font-semibold text-midnight-700 mb-1">Consultation Mode</label>
                <select
                  value={consultationType}
                  onChange={(e) => setConsultationType(e.target.value as 'in_person' | 'online')}
                  className="w-full px-3 py-2 rounded-xl border border-midnight-200 bg-white text-midnight-900"
                >
                  <option value="in_person">In-Person Clinic Visit</option>
                  <option value="online">Online Video Consult</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block font-semibold text-midnight-700 mb-1.5">
                Live Available Time Slots
              </label>
              {shiftedDateNotice && (
                <div className="mb-2 p-2 rounded-xl bg-teal-50 border border-teal-200 text-teal-900 text-[11px]">
                  {shiftedDateNotice}
                </div>
              )}
              {loadingSlots ? (
                <div className="flex items-center gap-2 text-midnight-500 py-2">
                  <Loader2 className="w-4 h-4 animate-spin" /> Checking doctor availability...
                </div>
              ) : slots.filter((s) => s.available).length === 0 ? (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900">
                  No available slots found for {selectedDate}. Please try another date.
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
                Health Concern / Notes for Doctor
              </label>
              <textarea
                rows={2}
                value={symptoms}
                onChange={(e) => setSymptoms(e.target.value)}
                placeholder="Briefly describe symptoms or reason for visit..."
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
                I explicitly consent to share my appointment details and health summary with{' '}
                <strong>{clinic.name}</strong> to confirm this booking.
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
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || !selectedSlot}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white font-semibold"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                Confirm Appointment
              </button>
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
};
