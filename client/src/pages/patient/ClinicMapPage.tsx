import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  MapPin,
  Navigation,
  Search,
  Loader2,
  Car,
  Bike,
  Footprints,
  LocateFixed,
  Building2,
  AlertTriangle,
  Clock,
  Calendar,
  ExternalLink,
  Phone,
  ArrowLeft,
  Crosshair,
  CheckCircle2,
} from 'lucide-react';
import { api } from '../../services/api';
import { Button } from '../../components/ui/Button';
import { DiscoveryBookingModal } from '../../components/sakhi/SakhiDiscoveryCards';
import type {
  DiscoveredClinic,
  DiscoverySearchResult,
  LocationSuggestion,
  TravelMode,
} from '../../../../shared/types';

interface MapNavigationState {
  initialResult?: DiscoverySearchResult | null;
  initialCoords?: { lat: number; lng: number; accuracy?: number } | null;
  initialLocationLabel?: string;
  initialManualQuery?: string;
  initialLocationMode?: 'geolocation' | 'manual';
  initialSpecialty?: string;
  initialSymptoms?: string;
  initialTravelMode?: TravelMode;
}

export const ClinicMapPage: React.FC = () => {
  const routerLocation = useLocation();
  const navigate = useNavigate();
  const navState = (routerLocation.state || {}) as MapNavigationState;

  const [symptoms, setSymptoms] = useState(navState.initialSymptoms || '');
  const [selectedSpecialty, setSelectedSpecialty] = useState(navState.initialSpecialty || 'all');
  const [locationMode, setLocationMode] = useState<'geolocation' | 'manual'>(
    navState.initialLocationMode || 'geolocation'
  );
  const [isTrackingLocation, setIsTrackingLocation] = useState(false);
  const [trackedCoords, setTrackedCoords] = useState<{ lat: number; lng: number; accuracy?: number } | null>(
    navState.initialCoords || null
  );
  const [actualLocationLabel, setActualLocationLabel] = useState(
    navState.initialLocationLabel || navState.initialResult?.location?.label || ''
  );
  const [manualQuery, setManualQuery] = useState(navState.initialManualQuery || '');
  const [locationSuggestions, setLocationSuggestions] = useState<LocationSuggestion[]>([]);
  const [isSuggesting, setIsSuggesting] = useState(false);
  const [travelMode, setTravelMode] = useState<TravelMode>(navState.initialTravelMode || 'driving');

  const [isDiscovering, setIsDiscovering] = useState(false);
  const [discoveryError, setDiscoveryError] = useState<string | null>(null);
  const [discoveryResult, setDiscoveryResult] = useState<DiscoverySearchResult | null>(
    navState.initialResult || null
  );
  const [focusedClinic, setFocusedClinic] = useState<DiscoveredClinic | null>(
    navState.initialResult?.clinics?.[0] || null
  );
  const [bookingClinic, setBookingClinic] = useState<DiscoveredClinic | null>(null);

  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const userLayerRef = useRef<L.LayerGroup | null>(null);
  const clinicMarkersRef = useRef<Map<string, L.Marker>>(new Map());
  const watchIdRef = useRef<number | null>(null);
  const lastSearchedCoordsRef = useRef<{ lat: number; lng: number } | null>(
    navState.initialCoords ? { lat: navState.initialCoords.lat, lng: navState.initialCoords.lng } : null
  );

  // Initialize Leaflet Map once
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const initLat =
      navState.initialResult?.location?.lat ??
      navState.initialCoords?.lat ??
      12.9716;
    const initLng =
      navState.initialResult?.location?.lng ??
      navState.initialCoords?.lng ??
      77.5946;

    const map = L.map(mapContainerRef.current, {
      center: [initLat, initLng],
      zoom: 13,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    userLayerRef.current = L.layerGroup().addTo(map);
    markersLayerRef.current = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      markersLayerRef.current = null;
      userLayerRef.current = null;
      clinicMarkersRef.current.clear();
    };
  }, []);

  // Cleanup geolocation watcher on unmount
  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  // Autocomplete for manual search
  useEffect(() => {
    const trimmed = manualQuery.trim();
    if (locationMode !== 'manual' || trimmed.length < 3) {
      setLocationSuggestions([]);
      return;
    }
    const t = setTimeout(async () => {
      setIsSuggesting(true);
      try {
        const res = await api.suggestLocations(trimmed);
        if (res.success && Array.isArray(res.data)) {
          setLocationSuggestions(res.data);
        }
      } catch {
        setLocationSuggestions([]);
      } finally {
        setIsSuggesting(false);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [manualQuery, locationMode]);

  const runMapSearch = useCallback(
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
        setDiscoveryError('Please enable live GPS tracking or switch to Area / PIN search.');
        return;
      }
      if (source === 'manual' && queryText.length < 2) {
        setDiscoveryError('Enter at least 2 characters for a locality, city, or 6-digit PIN code.');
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
        setFocusedClinic(res.data?.clinics?.[0] || null);
        if (res.data?.location?.label) {
          setActualLocationLabel(res.data.location.label);
        }
      } catch (err: any) {
        setDiscoveryError(err?.message || 'Failed to load nearby clinics and hospitals.');
      } finally {
        setIsDiscovering(false);
      }
    },
    [locationMode, travelMode, trackedCoords, manualQuery, symptoms, selectedSpecialty]
  );

  const stopTracking = useCallback(() => {
    if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setIsTrackingLocation(false);
  }, []);

  const startLiveTracking = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setDiscoveryError('Geolocation is not supported in this browser. Enter an area or PIN manually.');
      setLocationMode('manual');
      return;
    }

    setLocationMode('geolocation');
    setDiscoveryError(null);
    setIsTrackingLocation(true);

    const onPos = async (pos: GeolocationPosition) => {
      const next = {
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracy: Math.round(pos.coords.accuracy),
      };
      setTrackedCoords(next);

      const prev = lastSearchedCoordsRef.current;
      const moved =
        !prev ||
        Math.abs(prev.lat - next.lat) > 0.0025 ||
        Math.abs(prev.lng - next.lng) > 0.0025;

      if (moved) {
        lastSearchedCoordsRef.current = { lat: next.lat, lng: next.lng };
        try {
          const rev = await api.reverseGeocode(next.lat, next.lng, true);
          if (rev.success && rev.data?.label) {
            setActualLocationLabel(rev.data.label);
          }
        } catch {}
        await runMapSearch({ source: 'geolocation', coords: next });
      }
    };

    const onErr = (err: GeolocationPositionError) => {
      stopTracking();
      setDiscoveryError(
        err.code === err.PERMISSION_DENIED
          ? 'Location permission denied. You can search by area, city, or PIN code instead.'
          : 'Unable to determine your current GPS position.'
      );
      setLocationMode('manual');
    };

    navigator.geolocation.getCurrentPosition(onPos, onErr, {
      enableHighAccuracy: true,
      timeout: 10000,
      maximumAge: 20000,
    });

    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
    }
    watchIdRef.current = navigator.geolocation.watchPosition(onPos, () => {}, {
      enableHighAccuracy: true,
      maximumAge: 20000,
      timeout: 15000,
    });
  }, [runMapSearch, stopTracking]);

  // Auto-start GPS if user opened ClinicMapPage directly with no initial search
  useEffect(() => {
    if (!navState.initialResult && !navState.initialManualQuery && !navState.initialCoords) {
      startLiveTracking();
    }
  }, []);

  // Update User Blue-Dot Marker + Radius Circle on Map
  useEffect(() => {
    const map = mapInstanceRef.current;
    const userLayer = userLayerRef.current;
    if (!map || !userLayer) return;

    userLayer.clearLayers();
    const centerLat = discoveryResult?.location?.lat ?? trackedCoords?.lat;
    const centerLng = discoveryResult?.location?.lng ?? trackedCoords?.lng;

    if (typeof centerLat === 'number' && typeof centerLng === 'number') {
      const userIcon = L.divIcon({
        className: 'medimate-user-pin',
        html: `<div style="position:relative;width:22px;height:22px;display:flex;align-items:center;justify-content:center;">
                 <span style="position:absolute;inset:-6px;border-radius:9999px;background:rgba(25,118,210,0.22);border:1px solid rgba(25,118,210,0.45);"></span>
                 <span style="width:14px;height:14px;border-radius:9999px;background:#1976D2;border:2.5px solid #ffffff;box-shadow:0 2px 6px rgba(0,0,0,0.35);"></span>
               </div>`,
        iconSize: [22, 22],
        iconAnchor: [11, 11],
      });

      L.marker([centerLat, centerLng], { icon: userIcon, zIndexOffset: 500 })
        .bindPopup(
          `<div style="font-size:12px;font-weight:700;color:#0D47A1;">Your Location</div>
           <div style="font-size:11px;color:#475569;">${actualLocationLabel || 'Current position'}</div>`
        )
        .addTo(userLayer);

      const radiusM = (discoveryResult?.searchRadiusKm || 6) * 1000;
      L.circle([centerLat, centerLng], {
        radius: radiusM,
        color: '#0D9488',
        weight: 1.5,
        dashArray: '6 6',
        fillColor: '#14B8A6',
        fillOpacity: 0.06,
      }).addTo(userLayer);
    }
  }, [discoveryResult, trackedCoords, actualLocationLabel]);

  // Update Clinic & Hospital Markers on Map and fit bounds
  useEffect(() => {
    const map = mapInstanceRef.current;
    const layer = markersLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    clinicMarkersRef.current.clear();

    const clinics = discoveryResult?.clinics || [];
    const boundsPoints: L.LatLngExpression[] = [];

    const originLat = discoveryResult?.location?.lat ?? trackedCoords?.lat;
    const originLng = discoveryResult?.location?.lng ?? trackedCoords?.lng;
    if (typeof originLat === 'number' && typeof originLng === 'number') {
      boundsPoints.push([originLat, originLng]);
    }

    clinics.forEach((clinic, index) => {
      const isLive = clinic.bookingMode === 'medimate_live';
      const isSelected = focusedClinic?.id === clinic.id;
      const pinColor = isSelected ? '#E11D48' : isLive ? '#0D9488' : '#1565C0';

      const markerIcon = L.divIcon({
        className: 'medimate-clinic-pin',
        html: `<div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);">
                 <div style="background:${pinColor};color:#fff;font-size:11px;font-weight:800;padding:4px 8px;border-radius:9999px;border:2px solid #fff;box-shadow:0 3px 10px rgba(0,0,0,0.3);white-space:nowrap;display:flex;align-items:center;gap:4px;">
                   <span>${clinic.facilityType === 'hospital' ? '🏥' : '🩺'}</span>
                   <span>${index + 1}</span>
                 </div>
                 <div style="width:0;height:0;border-left:5px solid transparent;border-right:5px solid transparent;border-top:6px solid ${pinColor};margin-top:-1px;"></div>
               </div>`,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });

      const marker = L.marker([clinic.lat, clinic.lng], {
        icon: markerIcon,
        zIndexOffset: isSelected ? 400 : 100,
      }).addTo(layer);

      const safeName = clinic.name.replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const safeAddr = clinic.address.replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const distText =
        clinic.distanceKm !== null
          ? `${clinic.distanceKm} km${clinic.durationMinutes ? ` (~${clinic.durationMinutes} min)` : ''}`
          : 'Distance unavailable';

      marker.bindPopup(
        `<div style="min-width:190px;font-family:system-ui,sans-serif;">
           <div style="font-weight:800;font-size:13px;color:#0F172A;margin-bottom:2px;">${safeName}</div>
           <div style="font-size:11px;font-weight:600;color:#0D9488;margin-bottom:4px;">${clinic.specialization}</div>
           <div style="font-size:11px;color:#475569;margin-bottom:4px;">${safeAddr}</div>
           <div style="font-size:11px;font-weight:700;color:#1E293B;">${distText} • ${clinic.feeDisplay}</div>
         </div>`
      );

      marker.on('click', () => {
        setFocusedClinic(clinic);
      });

      clinicMarkersRef.current.set(clinic.id, marker);
      boundsPoints.push([clinic.lat, clinic.lng]);
    });

    if (boundsPoints.length > 1) {
      const bounds = L.latLngBounds(boundsPoints);
      map.fitBounds(bounds, { padding: [48, 48], maxZoom: 15 });
    } else if (boundsPoints.length === 1) {
      map.setView(boundsPoints[0], 13);
    }
  }, [discoveryResult, focusedClinic?.id, trackedCoords]);

  const handleSelectClinicCard = (clinic: DiscoveredClinic) => {
    setFocusedClinic(clinic);
    const map = mapInstanceRef.current;
    const marker = clinicMarkersRef.current.get(clinic.id);
    if (map) {
      map.flyTo([clinic.lat, clinic.lng], 15, { duration: 0.6 });
    }
    if (marker) {
      marker.openPopup();
    }
  };

  const handleRecenterOnUser = () => {
    const map = mapInstanceRef.current;
    const lat = discoveryResult?.location?.lat ?? trackedCoords?.lat;
    const lng = discoveryResult?.location?.lng ?? trackedCoords?.lng;
    if (map && typeof lat === 'number' && typeof lng === 'number') {
      map.flyTo([lat, lng], 14, { duration: 0.6 });
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-4 animate-fade-in text-[#26364A]">
      {/* Top Header & Navigation Back */}
      <div className="bg-white p-4 sm:p-5 rounded-3xl border border-[#D7EBFB] shadow-[0_4px_20px_rgba(25,118,210,0.05)] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate('/patient/consult')}
              className="p-2 rounded-xl bg-surface-50 hover:bg-teal-50 border border-midnight-200 text-midnight-700"
              title="Back to Consult Doctor"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#E0F2F1] text-[#00796B] border border-[#B2DFDB] text-[11px] font-bold mb-1">
                <LocateFixed className="w-3 h-3" /> Real-Time Clinic & Hospital Map
              </div>
              <h1 className="text-xl font-black text-[#26364A] font-display">
                Find Nearby Clinics & Book Appointment
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-1.5 bg-surface-50 p-1 rounded-xl border border-midnight-200">
            <button
              type="button"
              onClick={() => setLocationMode('geolocation')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                locationMode === 'geolocation' ? 'bg-teal-600 text-white' : 'text-midnight-700 hover:bg-white'
              }`}
            >
              Live GPS
            </button>
            <button
              type="button"
              onClick={() => {
                stopTracking();
                setLocationMode('manual');
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                locationMode === 'manual' ? 'bg-teal-600 text-white' : 'text-midnight-700 hover:bg-white'
              }`}
            >
              Search Area / PIN
            </button>
          </div>
        </div>

        {/* Search Controls Row */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-center">
          <div className="lg:col-span-3">
            <input
              type="text"
              value={symptoms}
              onChange={e => setSymptoms(e.target.value)}
              placeholder="Symptoms (e.g. fever, skin rash)..."
              className="w-full px-3 py-2 text-xs bg-surface-50 border border-midnight-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
          </div>

          <div className="lg:col-span-2">
            <select
              value={selectedSpecialty}
              onChange={e => setSelectedSpecialty(e.target.value)}
              className="w-full px-3 py-2 text-xs font-semibold bg-white border border-midnight-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500"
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

          <div className="lg:col-span-4 relative">
            {locationMode === 'geolocation' ? (
              <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-surface-50 border border-midnight-200 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                      isTrackingLocation ? 'bg-emerald-500 animate-pulse' : trackedCoords ? 'bg-teal-500' : 'bg-slate-300'
                    }`}
                  />
                  <span className="truncate font-medium text-midnight-700">
                    {actualLocationLabel ||
                      (trackedCoords
                        ? `${trackedCoords.lat.toFixed(4)}, ${trackedCoords.lng.toFixed(4)}`
                        : 'GPS ready')}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={startLiveTracking}
                  className="text-[11px] font-bold text-teal-700 hover:underline shrink-0"
                >
                  {isTrackingLocation ? 'Refresh' : 'Track GPS'}
                </button>
              </div>
            ) : (
              <form
                onSubmit={e => {
                  e.preventDefault();
                  setLocationSuggestions([]);
                  runMapSearch({ source: 'manual', query: manualQuery });
                }}
                className="flex gap-1.5"
              >
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-midnight-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={manualQuery}
                    onChange={e => setManualQuery(e.target.value)}
                    placeholder="Area, city, or PIN code..."
                    className="w-full pl-8 pr-2 py-2 text-xs bg-surface-50 border border-midnight-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                </div>
                <Button type="submit" size="sm" variant="primary" isLoading={isDiscovering}>
                  Search
                </Button>
              </form>
            )}

            {locationMode === 'manual' && (isSuggesting || locationSuggestions.length > 0) && (
              <div className="absolute left-0 right-0 top-full mt-1 z-30 bg-white border border-midnight-200 rounded-xl shadow-lg divide-y divide-midnight-100 max-h-48 overflow-y-auto">
                {isSuggesting && (
                  <div className="px-3 py-2 text-xs text-midnight-500 flex items-center gap-1.5">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" /> Finding places...
                  </div>
                )}
                {locationSuggestions.map((s, idx) => (
                  <button
                    key={`${s.label}-${idx}`}
                    type="button"
                    onClick={() => {
                      setManualQuery(s.label);
                      setLocationSuggestions([]);
                      runMapSearch({ source: 'manual', query: s.label });
                    }}
                    className="w-full text-left px-3 py-2 hover:bg-teal-50 text-xs text-midnight-800 flex items-start gap-1.5"
                  >
                    <MapPin className="w-3.5 h-3.5 text-teal-600 shrink-0 mt-0.5" />
                    <span>{s.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-3 flex items-center justify-end gap-1.5">
            {(
              [
                { id: 'driving', icon: Car, label: 'Car' },
                { id: 'two_wheeler', icon: Bike, label: 'Bike' },
                { id: 'walking', icon: Footprints, label: 'Walk' },
              ] as const
            ).map(m => {
              const Icon = m.icon;
              const active = travelMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setTravelMode(m.id);
                    if (discoveryResult) runMapSearch({ mode: m.id });
                  }}
                  className={`px-2.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1 ${
                    active ? 'bg-teal-600 text-white border-teal-600' : 'bg-white text-midnight-700 border-midnight-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{m.label}</span>
                </button>
              );
            })}
            <Button
              size="sm"
              variant="primary"
              isLoading={isDiscovering}
              onClick={() => runMapSearch()}
              icon={<Search className="w-3.5 h-3.5" />}
            >
              Find
            </Button>
          </div>
        </div>

        {discoveryError && (
          <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span>{discoveryError}</span>
          </div>
        )}

        {discoveryResult && discoveryResult.warnings.length > 0 && (
          <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs space-y-1">
            {discoveryResult.warnings.map((w, i) => (
              <div key={i} className="flex items-start gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                <span>{w}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Main Google-Maps-Style Split View: Left Clinic List + Right Live Map */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 h-[calc(100vh-17rem)] min-h-[540px]">
        {/* Left: Clinics & Hospitals List */}
        <div className="lg:col-span-5 bg-white rounded-3xl border border-[#D7EBFB] shadow-sm flex flex-col overflow-hidden">
          <div className="px-4 py-3 border-b border-[#D7EBFB] bg-[#F4F9FD] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-black text-[#0D47A1]">
              <Building2 className="w-4 h-4 text-teal-600" />
              <span>
                {discoveryResult
                  ? `${discoveryResult.clinics.length} ${discoveryResult.specialty} Options`
                  : 'Nearby Clinics & Hospitals'}
              </span>
            </div>
            {discoveryResult?.expandedSearch && discoveryResult.searchRadiusKm && (
              <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                Extended {discoveryResult.searchRadiusKm} km
              </span>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
            {isDiscovering && !discoveryResult ? (
              <div className="py-16 text-center text-xs text-midnight-500 space-y-2">
                <Loader2 className="w-6 h-6 animate-spin text-teal-600 mx-auto" />
                <p>Searching nearby clinics, hospitals, and live routes...</p>
              </div>
            ) : !discoveryResult || discoveryResult.clinics.length === 0 ? (
              <div className="py-12 px-4 text-center text-xs text-midnight-500 space-y-2">
                <MapPin className="w-8 h-8 text-midnight-300 mx-auto" />
                <p className="font-semibold text-midnight-700">No clinics loaded yet</p>
                <p>Tap Track GPS or enter your locality / PIN code above to view clinics on the live map.</p>
              </div>
            ) : (
              discoveryResult.clinics.map((clinic, idx) => {
                const isSelected = focusedClinic?.id === clinic.id;
                const isLive = clinic.bookingMode === 'medimate_live';
                return (
                  <div
                    key={clinic.id}
                    onClick={() => handleSelectClinicCard(clinic)}
                    className={`rounded-2xl border p-3.5 cursor-pointer transition-all space-y-2 ${
                      isSelected
                        ? 'bg-teal-50/60 border-teal-500 shadow-sm ring-1 ring-teal-500/20'
                        : 'bg-white border-midnight-200 hover:border-teal-300'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2 min-w-0">
                        <span
                          className={`w-6 h-6 rounded-full text-white text-[11px] font-black flex items-center justify-center shrink-0 mt-0.5 ${
                            isSelected ? 'bg-rose-600' : isLive ? 'bg-teal-600' : 'bg-ocean-600'
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <h3 className="text-sm font-bold text-midnight-950 truncate">{clinic.name}</h3>
                          <p className="text-[11px] font-semibold text-teal-700">
                            {clinic.doctorName ? `${clinic.doctorName} • ` : ''}
                            {clinic.specialization}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${
                          clinic.clinicOpenStatus === 'open'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : clinic.clinicOpenStatus === 'closed'
                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                            : 'bg-slate-100 text-slate-700 border-slate-200'
                        }`}
                      >
                        {clinic.clinicOpenStatus === 'open'
                          ? 'Open'
                          : clinic.clinicOpenStatus === 'closed'
                          ? 'Closed'
                          : 'Hours Unverified'}
                      </span>
                    </div>

                    <p className="text-[11px] text-midnight-600 flex items-start gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-midnight-400 shrink-0 mt-0.5" />
                      <span className="line-clamp-2">{clinic.address}</span>
                    </p>

                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-midnight-700 font-semibold">
                      {clinic.distanceKm !== null && (
                        <span className="px-2 py-0.5 rounded-lg bg-surface-50 border border-midnight-100">
                          {clinic.distanceKm} km {clinic.durationMinutes ? `(~${clinic.durationMinutes} min)` : ''}
                        </span>
                      )}
                      <span className="px-2 py-0.5 rounded-lg bg-surface-50 border border-midnight-100">
                        {clinic.feeDisplay}
                      </span>
                      {clinic.nextAvailableSlot && (
                        <span className="px-2 py-0.5 rounded-lg bg-ocean-50 text-ocean-800 border border-ocean-200 inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" /> Next: {clinic.nextAvailableSlot}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={e => {
                          e.stopPropagation();
                          setBookingClinic(clinic);
                        }}
                        className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 ${
                          isLive
                            ? 'bg-teal-600 hover:bg-teal-700 text-white'
                            : 'bg-ocean-600 hover:bg-ocean-700 text-white'
                        }`}
                      >
                        <Calendar className="w-3.5 h-3.5" />
                        {isLive ? 'Take Appointment Details' : 'View & Apply'}
                      </button>
                      <a
                        href={clinic.directionsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={e => e.stopPropagation()}
                        className="px-3 py-2 rounded-xl border border-midnight-200 hover:bg-surface-50 text-xs font-semibold text-midnight-800 inline-flex items-center gap-1"
                        title="Open Google Maps Directions"
                      >
                        <Navigation className="w-3.5 h-3.5 text-ocean-600" />
                        Route
                      </a>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Interactive Live Map + Selected Clinic Floating Card */}
        <div className="lg:col-span-7 relative bg-white rounded-3xl border border-[#D7EBFB] shadow-sm overflow-hidden min-h-[420px]">
          <div ref={mapContainerRef} className="w-full h-full z-0" />

          {/* Floating Map Legend & Recenter Button */}
          <div className="absolute top-3 right-3 z-[400] flex flex-col gap-2 items-end">
            <button
              type="button"
              onClick={handleRecenterOnUser}
              className="px-3 py-2 rounded-xl bg-white/95 backdrop-blur-sm border border-midnight-200 shadow-md text-xs font-bold text-midnight-900 hover:bg-teal-50 inline-flex items-center gap-1.5"
            >
              <Crosshair className="w-4 h-4 text-[#1976D2]" />
              Center on Location
            </button>
            <div className="px-2.5 py-1.5 rounded-xl bg-white/95 backdrop-blur-sm border border-midnight-200 shadow-sm text-[10px] font-semibold text-midnight-700 space-y-0.5">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#1976D2] inline-block" /> Your Location
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#0D9488] inline-block" /> MediMate Live Booking
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#1565C0] inline-block" /> External Clinic / Hospital
              </div>
            </div>
          </div>

          {/* Selected Clinic Bottom Overlay Card on Map */}
          {focusedClinic && (
            <div className="absolute bottom-3 left-3 right-3 z-[400] bg-white/95 backdrop-blur-md rounded-2xl border border-[#D7EBFB] shadow-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-black text-midnight-950 truncate">{focusedClinic.name}</span>
                  {focusedClinic.bookingMode === 'medimate_live' && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-teal-50 text-teal-800 text-[10px] font-bold border border-teal-200 shrink-0">
                      <CheckCircle2 className="w-3 h-3" /> Instant Booking
                    </span>
                  )}
                </div>
                <p className="text-xs text-midnight-600 truncate">
                  {focusedClinic.address}
                </p>
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-midnight-700">
                  {focusedClinic.distanceKm !== null && (
                    <span>{focusedClinic.distanceKm} km (~{focusedClinic.durationMinutes} min)</span>
                  )}
                  <span>•</span>
                  <span>{focusedClinic.feeDisplay}</span>
                  {focusedClinic.phone && (
                    <>
                      <span>•</span>
                      <a href={`tel:${focusedClinic.phone}`} className="text-teal-700 hover:underline inline-flex items-center gap-1">
                        <Phone className="w-3 h-3" /> {focusedClinic.phone}
                      </a>
                    </>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={focusedClinic.directionsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-2 rounded-xl border border-midnight-200 bg-white hover:bg-surface-50 text-xs font-bold text-midnight-800 inline-flex items-center gap-1"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-ocean-600" />
                  Directions
                </a>
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => setBookingClinic(focusedClinic)}
                  icon={<Calendar className="w-3.5 h-3.5" />}
                >
                  Book Appointment
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Appointment Details & Booking Modal */}
      <DiscoveryBookingModal
        clinic={bookingClinic}
        defaultSymptoms={symptoms}
        onClose={() => setBookingClinic(null)}
        onBookingConfirmed={() => {
          window.dispatchEvent(new Event('medimate:notifications-refresh'));
        }}
      />
    </div>
  );
};
