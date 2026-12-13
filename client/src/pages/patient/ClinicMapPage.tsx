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
  Star,
  Layers,
  Activity,
  KeyRound,
} from 'lucide-react';
import { api } from '../../services/api';
import { Button } from '../../components/ui/Button';
import { DiscoveryBookingModal } from '../../components/sakhi/SakhiDiscoveryCards';
import { useSakhi } from '../../contexts/SakhiContext';
import type {
  DiscoveredClinic,
  DiscoverySearchResult,
  LocationSuggestion,
  TravelMode,
} from '../../../../shared/types';

type MapStyleLayer = 'roadmap' | 'satellite' | 'hybrid' | 'terrain';

function mapSpecialtyLabel(specialty: string, language: 'en' | 'kn'): string {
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
  };
  return labels[specialty] || specialty;
}

let googleMapsScriptPromise: Promise<any> | null = null;

function loadGoogleMapsSdk(apiKey: string): Promise<any> {
  if (typeof window === 'undefined') return Promise.reject(new Error('No window'));
  const w = window as any;
  if (w.google?.maps?.Map) {
    return Promise.resolve(w.google);
  }
  if (googleMapsScriptPromise) return googleMapsScriptPromise;

  googleMapsScriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-medimate-gmaps="1"]');
    if (existing) {
      existing.addEventListener('load', () => resolve((window as any).google));
      existing.addEventListener('error', () => reject(new Error('Failed to load Google Maps SDK')));
      return;
    }

    const script = document.createElement('script');
    script.dataset.medimateGmaps = '1';
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(
      apiKey
    )}&v=weekly&libraries=places,marker`;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      if ((window as any).google?.maps?.Map) {
        resolve((window as any).google);
      } else {
        googleMapsScriptPromise = null;
        reject(new Error('Google Maps SDK loaded without Map constructor'));
      }
    };
    script.onerror = () => {
      googleMapsScriptPromise = null;
      reject(new Error('Failed to load Google Maps SDK'));
    };
    document.head.appendChild(script);
  });

  return googleMapsScriptPromise;
}

interface MapNavigationState {
  initialResult?: DiscoverySearchResult | null;
  initialClinic?: DiscoveredClinic | null;
  initialCoords?: { lat: number; lng: number; accuracy?: number } | null;
  initialLocationLabel?: string;
  initialManualQuery?: string;
  initialLocationMode?: 'geolocation' | 'manual';
  initialSpecialty?: string;
  initialSymptoms?: string;
  initialTravelMode?: TravelMode;
  initialSelectedClinicId?: string;
  language?: 'en' | 'kn';
}

export const ClinicMapPage: React.FC = () => {
  const routerLocation = useLocation();
  const navigate = useNavigate();
  const { language: sakhiLanguage } = useSakhi();
  const navState = (routerLocation.state || {}) as MapNavigationState;
  const uiLanguage = navState.language || sakhiLanguage;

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
  const [locationSuggestionError, setLocationSuggestionError] = useState<string | null>(null);
  const [isSuggesting, setIsSuggesting] = useState(false);
  const [travelMode, setTravelMode] = useState<TravelMode>(navState.initialTravelMode || 'driving');

  const [isDiscovering, setIsDiscovering] = useState(false);
  const [discoveryError, setDiscoveryError] = useState<string | null>(null);
  const [discoveryResult, setDiscoveryResult] = useState<DiscoverySearchResult | null>(
    navState.initialResult || null
  );
  const [focusedClinic, setFocusedClinic] = useState<DiscoveredClinic | null>(
    navState.initialResult?.clinics?.[0] || navState.initialClinic || null
  );
  const [bookingClinic, setBookingClinic] = useState<DiscoveredClinic | null>(() =>
    navState.initialSelectedClinicId
      ? navState.initialResult?.clinics.find(clinic => clinic.id === navState.initialSelectedClinicId) ||
        navState.initialClinic ||
        null
      : navState.initialClinic || null
  );

  const clientGoogleMapsKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
  const [googleMapsLoaded, setGoogleMapsLoaded] = useState(false);
  const [googleMapsError, setGoogleMapsError] = useState<string | null>(null);
  const [mapStyle, setMapStyle] = useState<MapStyleLayer>('roadmap');
  const [showTrafficLayer, setShowTrafficLayer] = useState(false);

  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const leafletStreetLayerRef = useRef<L.TileLayer | null>(null);
  const leafletSatLayerRef = useRef<L.TileLayer | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const userLayerRef = useRef<L.LayerGroup | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);
  const clinicMarkersRef = useRef<Map<string, L.Marker>>(new Map());

  // Google Maps JS SDK refs (active when VITE_GOOGLE_MAPS_API_KEY is set)
  const gMapRef = useRef<any>(null);
  const gMarkersRef = useRef<Map<string, any>>(new Map());
  const gUserMarkerRef = useRef<any>(null);
  const gRadiusCircleRef = useRef<any>(null);
  const gRoutePolylineRef = useRef<any>(null);
  const gInfoWindowRef = useRef<any>(null);
  const gTrafficLayerRef = useRef<any>(null);

  const watchIdRef = useRef<number | null>(null);
  const lastSearchedCoordsRef = useRef<{ lat: number; lng: number } | null>(
    navState.initialCoords ? { lat: navState.initialCoords.lat, lng: navState.initialCoords.lng } : null
  );

  useEffect(() => {
    if (!navState.initialResult) {
      if (navState.initialClinic) {
        setFocusedClinic(navState.initialClinic);
        setBookingClinic(navState.initialClinic);
        setSelectedSpecialty(navState.initialSpecialty || navState.initialClinic.specialization || 'all');
      }
      return;
    }

    setSymptoms(navState.initialSymptoms || '');
    setSelectedSpecialty(navState.initialSpecialty || navState.initialResult.specialty);
    setLocationMode(navState.initialLocationMode || navState.initialResult.location.source);
    setTrackedCoords(navState.initialCoords || null);
    setActualLocationLabel(navState.initialLocationLabel || navState.initialResult.location.label);
    setManualQuery(navState.initialManualQuery || '');
    setTravelMode(navState.initialTravelMode || navState.initialResult.travelMode);
    setDiscoveryResult(navState.initialResult);
    setFocusedClinic(
      navState.initialResult.clinics.find(clinic => clinic.id === navState.initialSelectedClinicId) ||
        navState.initialResult.clinics[0] ||
        null
    );
    setBookingClinic(
      navState.initialSelectedClinicId
        ? navState.initialResult.clinics.find(clinic => clinic.id === navState.initialSelectedClinicId) ||
            navState.initialClinic ||
            null
        : null
    );
    lastSearchedCoordsRef.current = navState.initialCoords
      ? { lat: navState.initialCoords.lat, lng: navState.initialCoords.lng }
      : null;
  }, [routerLocation.key]);

  // Load Google Maps JavaScript SDK (v=weekly) when client key is present
  useEffect(() => {
    if (!clientGoogleMapsKey) return;
    let active = true;
    const w = window as any;
    const prevAuthFailure = w.gm_authFailure;
    w.gm_authFailure = () => {
      if (active) {
        setGoogleMapsLoaded(false);
        setGoogleMapsError('Google Maps API key rejected or billing/Maps JS API not enabled; using OpenStreetMap instead.');
      }
      if (typeof prevAuthFailure === 'function') {
        prevAuthFailure();
      }
    };

    loadGoogleMapsSdk(clientGoogleMapsKey)
      .then(() => {
        if (active) {
          setGoogleMapsLoaded(true);
          setGoogleMapsError(null);
        }
      })
      .catch(err => {
        if (active) {
          setGoogleMapsLoaded(false);
          setGoogleMapsError(err?.message || 'Could not load Google Maps SDK; falling back to OpenStreetMap.');
        }
      });
    return () => {
      active = false;
      w.gm_authFailure = prevAuthFailure;
    };
  }, [clientGoogleMapsKey]);

  const useGoogleMapRenderer = Boolean(clientGoogleMapsKey && googleMapsLoaded && !googleMapsError);

  // Initialize Map (Google Maps JS API if configured & loaded, otherwise modern Leaflet + Satellite)
  useEffect(() => {
    if (!mapContainerRef.current) return;

    const initLat =
      navState.initialResult?.location?.lat ??
      navState.initialCoords?.lat ??
      12.9716;
    const initLng =
      navState.initialResult?.location?.lng ??
      navState.initialCoords?.lng ??
      77.5946;

    if (useGoogleMapRenderer) {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
        markersLayerRef.current = null;
        userLayerRef.current = null;
        routeLayerRef.current = null;
        clinicMarkersRef.current.clear();
      }
      const g = (window as any).google;
      const gMap = new g.maps.Map(mapContainerRef.current, {
        center: { lat: initLat, lng: initLng },
        zoom: 13,
        mapTypeId: mapStyle,
        mapTypeControl: false,
        fullscreenControl: true,
        streetViewControl: true,
        zoomControl: true,
        scaleControl: true,
        gestureHandling: 'greedy',
      });
      gMapRef.current = gMap;
      gInfoWindowRef.current = new g.maps.InfoWindow();
      gTrafficLayerRef.current = new g.maps.TrafficLayer();

      return () => {
        gMarkersRef.current.forEach(m => m.setMap?.(null));
        gMarkersRef.current.clear();
        gUserMarkerRef.current?.setMap?.(null);
        gRadiusCircleRef.current?.setMap?.(null);
        gRoutePolylineRef.current?.setMap?.(null);
        gTrafficLayerRef.current?.setMap?.(null);
        gMapRef.current = null;
      };
    }

    if (mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [initLat, initLng],
      zoom: 13,
      zoomControl: true,
    });

    const cartoApiKey = (import.meta.env.VITE_CARTO_API_KEY || '').trim();
    const streetLayer = cartoApiKey
      ? L.tileLayer(
          `https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png?key=${encodeURIComponent(cartoApiKey)}`,
          {
            attribution:
              '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; CARTO',
            maxZoom: 20,
          }
        )
      : L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
          maxZoom: 19,
        });
    const satLayer = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      {
        attribution: 'Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics, and &copy; OpenStreetMap contributors',
        maxZoom: 19,
      }
    );

    streetLayer.addTo(map);
    leafletStreetLayerRef.current = streetLayer;
    leafletSatLayerRef.current = satLayer;

    routeLayerRef.current = L.layerGroup().addTo(map);
    userLayerRef.current = L.layerGroup().addTo(map);
    markersLayerRef.current = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      leafletStreetLayerRef.current = null;
      leafletSatLayerRef.current = null;
      markersLayerRef.current = null;
      userLayerRef.current = null;
      routeLayerRef.current = null;
      clinicMarkersRef.current.clear();
    };
  }, [useGoogleMapRenderer]);

  // Sync map layer style (Roadmap/Satellite/Hybrid/Terrain) & Live Traffic
  useEffect(() => {
    if (useGoogleMapRenderer && gMapRef.current) {
      gMapRef.current.setMapTypeId(mapStyle);
      if (gTrafficLayerRef.current) {
        gTrafficLayerRef.current.setMap(showTrafficLayer ? gMapRef.current : null);
      }
      return;
    }

    const map = mapInstanceRef.current;
    const street = leafletStreetLayerRef.current;
    const sat = leafletSatLayerRef.current;
    if (!map || !street || !sat) return;

    const wantsSat = mapStyle === 'satellite' || mapStyle === 'hybrid';
    if (wantsSat) {
      if (map.hasLayer(street)) map.removeLayer(street);
      if (!map.hasLayer(sat)) map.addLayer(sat);
    } else {
      if (map.hasLayer(sat)) map.removeLayer(sat);
      if (!map.hasLayer(street)) map.addLayer(street);
    }
  }, [mapStyle, showTrafficLayer, useGoogleMapRenderer]);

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
      setLocationSuggestionError(null);
      return;
    }
    const t = setTimeout(async () => {
      setIsSuggesting(true);
      setLocationSuggestionError(null);
      try {
        const res = await api.suggestLocations(trimmed);
        if (res.success && Array.isArray(res.data)) {
          setLocationSuggestions(res.data);
        } else {
          setLocationSuggestions([]);
          setLocationSuggestionError(
            uiLanguage === 'kn'
              ? 'ಸ್ಥಳದ ಸಲಹೆಗಳು ತಾತ್ಕಾಲಿಕವಾಗಿ ಲಭ್ಯವಿಲ್ಲ. ಸ್ಥಳವನ್ನು ಕೈಯಾರೆ ನಮೂದಿಸಿ.'
              : 'Location suggestions are temporarily unavailable. Enter your location manually.'
          );
        }
      } catch {
        setLocationSuggestions([]);
        setLocationSuggestionError(
          uiLanguage === 'kn'
            ? 'ಸ್ಥಳದ ಸಲಹೆಗಳನ್ನು ಪಡೆಯಲಾಗಲಿಲ್ಲ. ಸ್ಥಳವನ್ನು ಕೈಯಾರೆ ನಮೂದಿಸಿ.'
            : 'Could not load location suggestions. Enter your location manually.'
        );
      } finally {
        setIsSuggesting(false);
      }
    }, 450);
    return () => clearTimeout(t);
  }, [manualQuery, locationMode, uiLanguage]);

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
        setDiscoveryError(
          uiLanguage === 'kn'
            ? 'GPS ಸ್ಥಳ ಪಡೆಯಿರಿ ಅಥವಾ ಪ್ರದೇಶ / ಪಿನ್ ಕೋಡ್ ಹುಡುಕಾಟಕ್ಕೆ ಬದಲಿಸಿ.'
            : 'Please enable live GPS tracking or switch to Area / PIN search.'
        );
        return;
      }
      if (source === 'manual' && queryText.length < 2) {
        setDiscoveryError(
          uiLanguage === 'kn'
            ? 'ಪ್ರದೇಶ, ನಗರ ಅಥವಾ 6 ಅಂಕಿಯ ಪಿನ್ ಕೋಡ್ ನಮೂದಿಸಿ.'
            : 'Enter at least 2 characters for a locality, city, or 6-digit PIN code.'
        );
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
          setDiscoveryError(
            uiLanguage === 'kn'
              ? 'ಹತ್ತಿರದ ಕ್ಲಿನಿಕ್‌ಗಳನ್ನು ಹುಡುಕಲಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಸ್ಥಳವನ್ನು ಪರಿಶೀಲಿಸಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'
              : res.error || 'Could not search nearby clinics right now.'
          );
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
        setDiscoveryError(
          uiLanguage === 'kn'
            ? 'ಹತ್ತಿರದ ಕ್ಲಿನಿಕ್‌ಗಳು ಮತ್ತು ಆಸ್ಪತ್ರೆಗಳನ್ನು ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'
            : err?.message || 'Failed to load nearby clinics and hospitals.'
        );
      } finally {
        setIsDiscovering(false);
      }
    },
    [locationMode, travelMode, trackedCoords, manualQuery, symptoms, selectedSpecialty, uiLanguage]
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
      setDiscoveryError(
        uiLanguage === 'kn'
          ? 'ಈ ಬ್ರೌಸರ್‌ನಲ್ಲಿ GPS ಲಭ್ಯವಿಲ್ಲ. ಪ್ರದೇಶ ಅಥವಾ ಪಿನ್ ಕೋಡ್ ಅನ್ನು ಕೈಯಾರೆ ನಮೂದಿಸಿ.'
          : 'Geolocation is not supported in this browser. Enter an area or PIN manually.'
      );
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
          ? uiLanguage === 'kn'
            ? 'ಸ್ಥಳ ಅನುಮತಿ ನಿರಾಕರಿಸಲಾಗಿದೆ. ಪ್ರದೇಶ, ನಗರ ಅಥವಾ ಪಿನ್ ಕೋಡ್ ಬಳಸಿ ಹುಡುಕಿ.'
            : 'Location permission denied. You can search by area, city, or PIN code instead.'
          : uiLanguage === 'kn'
            ? 'ನಿಮ್ಮ GPS ಸ್ಥಳವನ್ನು ಪಡೆಯಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'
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
  }, [runMapSearch, stopTracking, uiLanguage]);

  // Auto-start GPS if user opened ClinicMapPage directly with no initial search
  useEffect(() => {
    if (!navState.initialResult && !navState.initialManualQuery && !navState.initialCoords) {
      startLiveTracking();
    }
  }, []);

  // Update User Blue-Dot Marker + Radius Circle on Map (Google Maps & Leaflet)
  useEffect(() => {
    const centerLat = discoveryResult?.location?.lat ?? trackedCoords?.lat;
    const centerLng = discoveryResult?.location?.lng ?? trackedCoords?.lng;

    if (useGoogleMapRenderer && gMapRef.current) {
      const g = (window as any).google;
      gUserMarkerRef.current?.setMap?.(null);
      gRadiusCircleRef.current?.setMap?.(null);

      if (typeof centerLat === 'number' && typeof centerLng === 'number') {
        gUserMarkerRef.current = new g.maps.Marker({
          position: { lat: centerLat, lng: centerLng },
          map: gMapRef.current,
          title: actualLocationLabel || 'Your Location',
          zIndex: 900,
          icon: {
            path: g.maps.SymbolPath.CIRCLE,
            scale: 9,
            fillColor: '#1A73E8',
            fillOpacity: 1,
            strokeColor: '#FFFFFF',
            strokeWeight: 3,
          },
        });

        gRadiusCircleRef.current = new g.maps.Circle({
          map: gMapRef.current,
          center: { lat: centerLat, lng: centerLng },
          radius: (discoveryResult?.searchRadiusKm || 6) * 1000,
          strokeColor: '#0D9488',
          strokeOpacity: 0.45,
          strokeWeight: 1.5,
          fillColor: '#14B8A6',
          fillOpacity: 0.06,
        });
      }
      return;
    }

    const map = mapInstanceRef.current;
    const userLayer = userLayerRef.current;
    if (!map || !userLayer) return;

    userLayer.clearLayers();

    if (typeof centerLat === 'number' && typeof centerLng === 'number') {
      const userIcon = L.divIcon({
        className: 'medimate-user-pin',
        html: `<div style="position:relative;width:22px;height:22px;display:flex;align-items:center;justify-content:center;">
                 <span style="position:absolute;inset:-6px;border-radius:9999px;background:rgba(26,115,232,0.22);border:1px solid rgba(26,115,232,0.45);"></span>
                 <span style="width:14px;height:14px;border-radius:9999px;background:#1A73E8;border:2.5px solid #ffffff;box-shadow:0 2px 6px rgba(0,0,0,0.35);"></span>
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
  }, [discoveryResult, trackedCoords, actualLocationLabel, useGoogleMapRenderer]);

  // Update Clinic Markers & Route Polyline (Google Maps & Leaflet)
  useEffect(() => {
    const clinics = discoveryResult?.clinics || [];
    const originLat = discoveryResult?.location?.lat ?? trackedCoords?.lat;
    const originLng = discoveryResult?.location?.lng ?? trackedCoords?.lng;

    if (useGoogleMapRenderer && gMapRef.current) {
      const g = (window as any).google;
      gMarkersRef.current.forEach(m => m.setMap?.(null));
      gMarkersRef.current.clear();
      gRoutePolylineRef.current?.setMap?.(null);

      const bounds = new g.maps.LatLngBounds();
      let pointsCount = 0;

      if (typeof originLat === 'number' && typeof originLng === 'number') {
        bounds.extend({ lat: originLat, lng: originLng });
        pointsCount += 1;
      }

      clinics.forEach((clinic, index) => {
        const isLive = clinic.bookingMode === 'medimate_live';
        const isSelected = focusedClinic?.id === clinic.id;
        const pinColor = isSelected ? '#EA4335' : isLive ? '#0D9488' : '#1A73E8';

        const marker = new g.maps.Marker({
          position: { lat: clinic.lat, lng: clinic.lng },
          map: gMapRef.current,
          title: clinic.name,
          zIndex: isSelected ? 800 : 200,
          label: {
            text: String(index + 1),
            color: '#FFFFFF',
            fontWeight: '700',
            fontSize: '11px',
          },
          icon: {
            path: 'M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z',
            fillColor: pinColor,
            fillOpacity: 1,
            strokeColor: '#FFFFFF',
            strokeWeight: 1.8,
            scale: isSelected ? 1.8 : 1.5,
            anchor: new g.maps.Point(12, 22),
            labelOrigin: new g.maps.Point(12, 9.5),
          },
        });

        marker.addListener('click', () => {
          setFocusedClinic(clinic);
          const safeName = clinic.name.replace(/</g, '&lt;').replace(/>/g, '&gt;');
          const safeAddr = clinic.address.replace(/</g, '&lt;').replace(/>/g, '&gt;');
          const ratingHtml =
            typeof clinic.rating === 'number'
              ? `<div style="font-size:11px;font-weight:700;color:#B45309;margin-bottom:2px;">★ ${clinic.rating.toFixed(1)}${
                  typeof clinic.userRatingCount === 'number' ? ` (${clinic.userRatingCount} reviews)` : ''
                }</div>`
              : '';
          const distText =
            clinic.distanceKm !== null
              ? `${clinic.distanceKm} km${clinic.durationMinutes ? ` (~${clinic.durationMinutes} min)` : ''}`
              : 'Distance unavailable';
          gInfoWindowRef.current?.setContent(
            `<div style="min-width:200px;max-width:260px;font-family:system-ui,sans-serif;">
               <div style="font-weight:800;font-size:13px;color:#0F172A;margin-bottom:2px;">${safeName}</div>
               ${ratingHtml}
               <div style="font-size:11px;font-weight:600;color:#0D9488;margin-bottom:3px;">${clinic.specialization}</div>
               <div style="font-size:11px;color:#475569;margin-bottom:4px;">${safeAddr}</div>
               <div style="font-size:11px;font-weight:700;color:#1E293B;">${distText} • ${clinic.feeDisplay}</div>
             </div>`
          );
          gInfoWindowRef.current?.open(gMapRef.current, marker);
        });

        gMarkersRef.current.set(clinic.id, marker);
        bounds.extend({ lat: clinic.lat, lng: clinic.lng });
        pointsCount += 1;
      });

      // Draw live road route polyline to the focused clinic
      if (focusedClinic) {
        const pathPoints =
          focusedClinic.routePolyline && focusedClinic.routePolyline.length >= 2
            ? focusedClinic.routePolyline.map(([lat, lng]) => ({ lat, lng }))
            : typeof originLat === 'number' && typeof originLng === 'number'
            ? [
                { lat: originLat, lng: originLng },
                { lat: focusedClinic.lat, lng: focusedClinic.lng },
              ]
            : null;
        if (pathPoints) {
          gRoutePolylineRef.current = new g.maps.Polyline({
            path: pathPoints,
            geodesic: true,
            strokeColor: '#1A73E8',
            strokeOpacity: 0.9,
            strokeWeight: 5,
            map: gMapRef.current,
          });
        }
      }

      if (pointsCount > 1) {
        gMapRef.current.fitBounds(bounds, 48);
      } else if (pointsCount === 1 && typeof originLat === 'number' && typeof originLng === 'number') {
        gMapRef.current.setCenter({ lat: originLat, lng: originLng });
        gMapRef.current.setZoom(13);
      }
      return;
    }

    const map = mapInstanceRef.current;
    const layer = markersLayerRef.current;
    const routeLayer = routeLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    routeLayer?.clearLayers();
    clinicMarkersRef.current.clear();

    const boundsPoints: L.LatLngExpression[] = [];

    if (typeof originLat === 'number' && typeof originLng === 'number') {
      boundsPoints.push([originLat, originLng]);
    }

    // Draw road route polyline for currently focused clinic
    if (routeLayer && focusedClinic) {
      const polylineCoords: L.LatLngExpression[] | null =
        focusedClinic.routePolyline && focusedClinic.routePolyline.length >= 2
          ? focusedClinic.routePolyline
          : typeof originLat === 'number' && typeof originLng === 'number'
          ? [
              [originLat, originLng],
              [focusedClinic.lat, focusedClinic.lng],
            ]
          : null;
      if (polylineCoords) {
        L.polyline(polylineCoords, {
          color: '#1A73E8',
          weight: 5,
          opacity: 0.85,
          dashArray: focusedClinic.routePolyline ? undefined : '6 6',
        }).addTo(routeLayer);
      }
    }

    clinics.forEach((clinic, index) => {
      const isLive = clinic.bookingMode === 'medimate_live';
      const isSelected = focusedClinic?.id === clinic.id;
      const pinColor = isSelected ? '#EA4335' : isLive ? '#0D9488' : '#1A73E8';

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
      const ratingHtml =
        typeof clinic.rating === 'number'
          ? `<div style="font-size:11px;font-weight:700;color:#B45309;margin-bottom:2px;">★ ${clinic.rating.toFixed(1)}${
              typeof clinic.userRatingCount === 'number' ? ` (${clinic.userRatingCount})` : ''
            }</div>`
          : '';
      const distText =
        clinic.distanceKm !== null
          ? `${clinic.distanceKm} km${clinic.durationMinutes ? ` (~${clinic.durationMinutes} min)` : ''}`
          : 'Distance unavailable';

      marker.bindPopup(
        `<div style="min-width:190px;font-family:system-ui,sans-serif;">
           <div style="font-weight:800;font-size:13px;color:#0F172A;margin-bottom:2px;">${safeName}</div>
           ${ratingHtml}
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
  }, [discoveryResult, focusedClinic, trackedCoords, useGoogleMapRenderer]);

  const handleSelectClinicCard = (clinic: DiscoveredClinic) => {
    setFocusedClinic(clinic);
    if (useGoogleMapRenderer && gMapRef.current) {
      gMapRef.current.panTo({ lat: clinic.lat, lng: clinic.lng });
      gMapRef.current.setZoom(15);
      const gm = gMarkersRef.current.get(clinic.id);
      if (gm && (window as any).google?.maps?.event) {
        (window as any).google.maps.event.trigger(gm, 'click');
      }
      return;
    }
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
    const lat = discoveryResult?.location?.lat ?? trackedCoords?.lat;
    const lng = discoveryResult?.location?.lng ?? trackedCoords?.lng;
    if (typeof lat !== 'number' || typeof lng !== 'number') return;
    if (useGoogleMapRenderer && gMapRef.current) {
      gMapRef.current.panTo({ lat, lng });
      gMapRef.current.setZoom(14);
      return;
    }
    const map = mapInstanceRef.current;
    if (map) {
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
              title={uiLanguage === 'kn' ? 'ವೈದ್ಯರ ಸಮಾಲೋಚನೆಗೆ ಹಿಂತಿರುಗಿ' : 'Back to Consult Doctor'}
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <div className="flex flex-wrap items-center gap-1.5 mb-1">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#E0F2F1] text-[#00796B] border border-[#B2DFDB] text-[11px] font-bold">
                  <LocateFixed className="w-3 h-3" /> {uiLanguage === 'kn' ? 'ನೈಜ-ಸಮಯದ ಕ್ಲಿನಿಕ್ ಮತ್ತು ಆಸ್ಪತ್ರೆ ನಕ್ಷೆ' : 'Real-Time Clinic & Hospital Map'}
                </span>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                    useGoogleMapRenderer
                      ? 'bg-blue-50 text-[#1A73E8] border-blue-200'
                      : 'bg-teal-50 text-teal-800 border-teal-200'
                  }`}
                >
                  {useGoogleMapRenderer ? 'Google Maps Live (v=weekly)' : 'OpenStreetMap + Leaflet'}
                </span>
              </div>
              <h1 className="text-xl font-black text-[#26364A] font-display">
                {uiLanguage === 'kn' ? 'ಹತ್ತಿರದ ಕ್ಲಿನಿಕ್‌ಗಳನ್ನು ಹುಡುಕಿ ಮತ್ತು ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಬುಕ್ ಮಾಡಿ' : 'Find Nearby Clinics & Book Appointment'}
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
              {uiLanguage === 'kn' ? 'ಲೈವ್ GPS' : 'Live GPS'}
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
              {uiLanguage === 'kn' ? 'ಪ್ರದೇಶ / ಪಿನ್ ಹುಡುಕಿ' : 'Search Area / PIN'}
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
              placeholder={
                uiLanguage === 'kn'
                  ? 'ಲಕ್ಷಣಗಳು (ಉದಾ: ಜ್ವರ, ಚರ್ಮದ ದದ್ದು)...'
                  : 'Symptoms (e.g. fever, skin rash)...'
              }
              className="w-full px-3 py-2 text-xs bg-surface-50 border border-midnight-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
          </div>

          <div className="lg:col-span-2">
            <select
              value={selectedSpecialty}
              onChange={e => setSelectedSpecialty(e.target.value)}
              className="w-full px-3 py-2 text-xs font-semibold bg-white border border-midnight-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500"
            >
              <option value="all">{uiLanguage === 'kn' ? 'ಸ್ವಯಂಚಾಲಿತ / ಎಲ್ಲಾ ತಜ್ಞರು' : 'Auto / All Specialties'}</option>
              <option value="General Physician">{uiLanguage === 'kn' ? 'ಸಾಮಾನ್ಯ ವೈದ್ಯರು' : 'General Medicine'}</option>
              <option value="Cardiologist">{uiLanguage === 'kn' ? 'ಹೃದ್ರೋಗ' : 'Cardiology'}</option>
              <option value="Dermatologist">{uiLanguage === 'kn' ? 'ಚರ್ಮರೋಗ' : 'Dermatology'}</option>
              <option value="Dentist">{uiLanguage === 'kn' ? 'ದಂತ ವೈದ್ಯಕೀಯ' : 'Dentistry'}</option>
              <option value="Ophthalmologist">{uiLanguage === 'kn' ? 'ಕಣ್ಣು / ನೇತ್ರವಿಜ್ಞಾನ' : 'Eye / Ophthalmology'}</option>
              <option value="Orthopedic Specialist">{uiLanguage === 'kn' ? 'ಮೂಳೆ-ಸಂಧಿ' : 'Orthopedics'}</option>
              <option value="ENT Specialist">{uiLanguage === 'kn' ? 'ಕಿವಿ-ಮೂಗು-ಗಂಟಲು' : 'ENT'}</option>
              <option value="Neurologist">{uiLanguage === 'kn' ? 'ನರವಿಜ್ಞಾನ' : 'Neurology'}</option>
              <option value="General Surgeon">{uiLanguage === 'kn' ? 'ಸಾಮಾನ್ಯ ಶಸ್ತ್ರಚಿಕಿತ್ಸಕ' : 'General Surgeon'}</option>
              <option value="Pediatrician">{uiLanguage === 'kn' ? 'ಮಕ್ಕಳ ವೈದ್ಯಕೀಯ' : 'Pediatrics'}</option>
              <option value="Gynecologist">{uiLanguage === 'kn' ? 'ಸ್ತ್ರೀರೋಗ' : 'Gynecology'}</option>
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
                        : uiLanguage === 'kn' ? 'GPS ಸಿದ್ಧವಾಗಿದೆ' : 'GPS ready')}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={startLiveTracking}
                  className="text-[11px] font-bold text-teal-700 hover:underline shrink-0"
                >
                  {isTrackingLocation
                    ? uiLanguage === 'kn' ? 'ಮತ್ತೆ ಪರಿಶೀಲಿಸಿ' : 'Refresh'
                    : uiLanguage === 'kn' ? 'GPS ಸ್ಥಳ ಪಡೆಯಿರಿ' : 'Track GPS'}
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
                    placeholder={uiLanguage === 'kn' ? 'ಪ್ರದೇಶ, ನಗರ ಅಥವಾ ಪಿನ್ ಕೋಡ್...' : 'Area, city, or PIN code...'}
                    className="w-full pl-8 pr-2 py-2 text-xs bg-surface-50 border border-midnight-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                </div>
                <Button type="submit" size="sm" variant="primary" isLoading={isDiscovering}>
                  {uiLanguage === 'kn' ? 'ಹುಡುಕಿ' : 'Search'}
                </Button>
              </form>
            )}

            {locationMode === 'manual' && (isSuggesting || locationSuggestions.length > 0 || locationSuggestionError) && (
              <div className="absolute left-0 right-0 top-full mt-1 z-30 bg-white border border-midnight-200 rounded-xl shadow-lg divide-y divide-midnight-100 max-h-48 overflow-y-auto">
                {isSuggesting && (
                  <div className="px-3 py-2 text-xs text-midnight-500 flex items-center gap-1.5">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" /> {uiLanguage === 'kn' ? 'ಸ್ಥಳಗಳನ್ನು ಹುಡುಕಲಾಗುತ್ತಿದೆ...' : 'Finding places...'}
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
                {locationSuggestionError && (
                  <p className="px-3 py-2 text-xs text-amber-800" role="status">{locationSuggestionError}</p>
                )}
              </div>
            )}
          </div>

          <div className="lg:col-span-3 flex items-center justify-end gap-1.5">
            {(
              [
                { id: 'driving', icon: Car, label: uiLanguage === 'kn' ? 'ಕಾರು' : 'Car' },
                { id: 'two_wheeler', icon: Bike, label: uiLanguage === 'kn' ? 'ದ್ವಿಚಕ್ರ' : 'Bike' },
                { id: 'walking', icon: Footprints, label: uiLanguage === 'kn' ? 'ನಡಿಗೆ' : 'Walk' },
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
              {uiLanguage === 'kn' ? 'ಹುಡುಕಿ' : 'Find'}
            </Button>
          </div>
        </div>

        {googleMapsError && (
          <div className="p-2.5 rounded-xl bg-blue-50/80 border border-blue-200 text-[#0D47A1] text-xs flex items-start gap-2">
            <KeyRound className="w-4 h-4 text-[#1A73E8] shrink-0 mt-0.5" />
            <div>
              <span className="font-bold">{uiLanguage === 'kn' ? 'ನಕ್ಷೆ ಸೇವೆ ಸೂಚನೆ: ' : 'Map Provider Notice: '}</span>
              <span>{uiLanguage === 'kn' ? 'Google Maps ಲಭ್ಯವಿಲ್ಲ; OpenStreetMap ಪರ್ಯಾಯವಾಗಿ ಬಳಸಲಾಗುತ್ತಿದೆ.' : googleMapsError}</span>
            </div>
          </div>
        )}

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
                  ? `${discoveryResult.clinics.length} ${mapSpecialtyLabel(discoveryResult.specialty, uiLanguage)} ${uiLanguage === 'kn' ? 'ಆಯ್ಕೆಗಳು' : 'Options'}`
                    : uiLanguage === 'kn' ? 'ಹತ್ತಿರದ ಕ್ಲಿನಿಕ್‌ಗಳು ಮತ್ತು ಆಸ್ಪತ್ರೆಗಳು' : 'Nearby Clinics & Hospitals'}
              </span>
            </div>
            {discoveryResult?.expandedSearch && discoveryResult.searchRadiusKm && (
              <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                {uiLanguage === 'kn' ? `${discoveryResult.searchRadiusKm} ಕಿ.ಮೀ.ವರೆಗೆ ವಿಸ್ತರಿಸಲಾಗಿದೆ` : `Extended ${discoveryResult.searchRadiusKm} km`}
              </span>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
            {isDiscovering && !discoveryResult ? (
              <div className="py-16 text-center text-xs text-midnight-500 space-y-2">
                <Loader2 className="w-6 h-6 animate-spin text-teal-600 mx-auto" />
                <p>{uiLanguage === 'kn' ? 'ಹತ್ತಿರದ ಕ್ಲಿನಿಕ್‌ಗಳು, ಆಸ್ಪತ್ರೆಗಳು ಮತ್ತು ಪ್ರಯಾಣದ ದಾರಿಗಳನ್ನು ಹುಡುಕಲಾಗುತ್ತಿದೆ...' : 'Searching nearby clinics, hospitals, and live routes...'}</p>
              </div>
            ) : !discoveryResult || discoveryResult.clinics.length === 0 ? (
              <div className="py-12 px-4 text-center text-xs text-midnight-500 space-y-2">
                <MapPin className="w-8 h-8 text-midnight-300 mx-auto" />
                <p className="font-semibold text-midnight-700">{uiLanguage === 'kn' ? 'ಇನ್ನೂ ಕ್ಲಿನಿಕ್‌ಗಳನ್ನು ಪಡೆಯಲಾಗಿಲ್ಲ' : 'No clinics loaded yet'}</p>
                <p>{uiLanguage === 'kn' ? 'GPS ಸ್ಥಳ ಪಡೆಯಿರಿ ಅಥವಾ ಮೇಲಿನ ಸ್ಥಳದ ಬಾಕ್ಸಿನಲ್ಲಿ ಪ್ರದೇಶ / ಪಿನ್ ಕೋಡ್ ನಮೂದಿಸಿ.' : 'Tap Track GPS or enter your locality / PIN code above to view clinics on the live map.'}</p>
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
                          <p className="text-[11px] font-semibold text-teal-700 flex items-center gap-1.5 flex-wrap">
                            <span>
                              {clinic.doctorName ? `${clinic.doctorName} • ` : ''}
                              {mapSpecialtyLabel(clinic.specialization, uiLanguage)}
                            </span>
                            {typeof clinic.rating === 'number' && (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                                <Star className="w-2.5 h-2.5 fill-amber-500 text-amber-500" />
                                {clinic.rating.toFixed(1)}
                                {typeof clinic.userRatingCount === 'number' ? ` (${clinic.userRatingCount})` : ''}
                              </span>
                            )}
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
                          ? uiLanguage === 'kn' ? 'ತೆರೆದಿದೆ' : 'Open'
                          : clinic.clinicOpenStatus === 'closed'
                          ? uiLanguage === 'kn' ? 'ಮುಚ್ಚಿದೆ' : 'Closed'
                          : uiLanguage === 'kn' ? 'ಸಮಯ ಪರಿಶೀಲಿಸಿಲ್ಲ' : 'Hours Unverified'}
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
                        {uiLanguage === 'kn' && clinic.feeStatus !== 'verified' ? 'ಶುಲ್ಕದ ಮಾಹಿತಿ ಲಭ್ಯವಿಲ್ಲ' : clinic.feeDisplay}
                      </span>
                      {clinic.nextAvailableSlot && (
                        <span className="px-2 py-0.5 rounded-lg bg-ocean-50 text-ocean-800 border border-ocean-200 inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" /> {uiLanguage === 'kn' ? 'ಮುಂದಿನದು:' : 'Next:'} {clinic.nextAvailableSlot}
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
                        {isLive
                          ? uiLanguage === 'kn' ? 'ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಬುಕ್ ಮಾಡಿ' : 'Book Appointment'
                          : uiLanguage === 'kn' ? 'ಸಂಪರ್ಕ ವಿವರ ನೋಡಿ' : 'Contact & Book'}
                      </button>
                      <a
                        href={clinic.directionsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={e => e.stopPropagation()}
                        className="px-3 py-2 rounded-xl border border-midnight-200 hover:bg-surface-50 text-xs font-semibold text-midnight-800 inline-flex items-center gap-1"
                        title={uiLanguage === 'kn' ? 'ದಾರಿ ತೆರೆಯಿರಿ' : 'Open directions'}
                      >
                        <Navigation className="w-3.5 h-3.5 text-ocean-600" />
                        {uiLanguage === 'kn' ? 'ದಾರಿ' : 'Route'}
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

          {/* Floating Map Controls (Google Maps Style Layer/Traffic Switcher + Legend) */}
          <div className="absolute top-3 left-3 z-[400] flex flex-wrap items-center gap-1.5">
            <div className="flex items-center bg-white/95 backdrop-blur-sm border border-midnight-200 rounded-xl p-0.5 shadow-md text-[11px] font-bold">
              <Layers className="w-3.5 h-3.5 text-[#1A73E8] mx-1.5" />
              {(
                useGoogleMapRenderer
                  ? (['roadmap', 'satellite', 'hybrid', 'terrain'] as const)
                  : (['roadmap', 'satellite'] as const)
              ).map(layerId => (
                <button
                  key={layerId}
                  type="button"
                  onClick={() => setMapStyle(layerId)}
                  className={`px-2 py-1 rounded-lg capitalize transition-colors ${
                    mapStyle === layerId ? 'bg-[#1A73E8] text-white' : 'text-midnight-700 hover:bg-slate-100'
                  }`}
                >
                  {layerId === 'roadmap' ? (uiLanguage === 'kn' ? 'ನಕ್ಷೆ' : 'Map') : layerId}
                </button>
              ))}
            </div>

            {useGoogleMapRenderer && (
              <button
                type="button"
                onClick={() => setShowTrafficLayer(v => !v)}
                className={`px-2.5 py-1.5 rounded-xl border shadow-md text-[11px] font-bold inline-flex items-center gap-1 transition-colors ${
                  showTrafficLayer
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white/95 text-midnight-800 border-midnight-200 hover:bg-slate-50'
                }`}
              >
                <Activity className="w-3.5 h-3.5" />
                {uiLanguage === 'kn' ? 'ಸಂಚಾರ' : 'Traffic'}
              </button>
            )}
          </div>

          {/* Floating Map Legend & Recenter Button */}
          <div className="absolute top-3 right-3 z-[400] flex flex-col gap-2 items-end">
            <button
              type="button"
              onClick={handleRecenterOnUser}
              className="px-3 py-2 rounded-xl bg-white/95 backdrop-blur-sm border border-midnight-200 shadow-md text-xs font-bold text-midnight-900 hover:bg-teal-50 inline-flex items-center gap-1.5"
            >
              <Crosshair className="w-4 h-4 text-[#1976D2]" />
              {uiLanguage === 'kn' ? 'ನನ್ನ ಸ್ಥಳಕ್ಕೆ ಕೇಂದ್ರೀಕರಿಸಿ' : 'Center on Location'}
            </button>
            <div className="px-2.5 py-1.5 rounded-xl bg-white/95 backdrop-blur-sm border border-midnight-200 shadow-sm text-[10px] font-semibold text-midnight-700 space-y-0.5">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#1976D2] inline-block" /> {uiLanguage === 'kn' ? 'ನಿಮ್ಮ ಸ್ಥಳ' : 'Your Location'}
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#0D9488] inline-block" /> {uiLanguage === 'kn' ? 'MediMate ನೇರ ಬುಕ್ಕಿಂಗ್' : 'MediMate Live Booking'}
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#1565C0] inline-block" /> {uiLanguage === 'kn' ? 'ಬಾಹ್ಯ ಕ್ಲಿನಿಕ್ / ಆಸ್ಪತ್ರೆ' : 'External Clinic / Hospital'}
              </div>
            </div>
          </div>

          {/* Selected Clinic Bottom Overlay Card on Map */}
          {focusedClinic && (
            <div className="absolute bottom-3 left-3 right-3 z-[400] bg-white/95 backdrop-blur-md rounded-2xl border border-[#D7EBFB] shadow-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-black text-midnight-950 truncate">{focusedClinic.name}</span>
                  {typeof focusedClinic.rating === 'number' && (
                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 text-[10px] font-bold border border-amber-200 shrink-0">
                      <Star className="w-3 h-3 fill-amber-500 text-amber-500" />
                      {focusedClinic.rating.toFixed(1)}
                      {typeof focusedClinic.userRatingCount === 'number'
                        ? ` (${focusedClinic.userRatingCount})`
                        : ''}
                    </span>
                  )}
                  {focusedClinic.bookingMode === 'medimate_live' && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-teal-50 text-teal-800 text-[10px] font-bold border border-teal-200 shrink-0">
                      <CheckCircle2 className="w-3 h-3" /> {uiLanguage === 'kn' ? 'MediMate ಮೂಲಕ ಬುಕ್ ಮಾಡಿ' : 'MediMate Live Booking'}
                    </span>
                  )}
                </div>
                <p className="text-xs text-midnight-600 truncate">
                  {focusedClinic.address}
                </p>
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-midnight-700">
                  {focusedClinic.distanceKm !== null && (
                    <span>{focusedClinic.distanceKm} {uiLanguage === 'kn' ? 'ಕಿ.ಮೀ.' : 'km'} (~{focusedClinic.durationMinutes} {uiLanguage === 'kn' ? 'ನಿಮಿಷ' : 'min'})</span>
                  )}
                  <span>•</span>
                  <span>{uiLanguage === 'kn' && focusedClinic.feeStatus !== 'verified' ? 'ಶುಲ್ಕದ ಮಾಹಿತಿ ಲಭ್ಯವಿಲ್ಲ' : focusedClinic.feeDisplay}</span>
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
                  {uiLanguage === 'kn' ? 'ದಾರಿ' : 'Directions'}
                </a>
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => setBookingClinic(focusedClinic)}
                  icon={<Calendar className="w-3.5 h-3.5" />}
                >
                  {uiLanguage === 'kn' ? 'ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಬುಕ್ ಮಾಡಿ' : 'Book Appointment'}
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
        language={navState.language || sakhiLanguage}
        onClose={() => setBookingClinic(null)}
        onBookingConfirmed={() => {
          window.dispatchEvent(new Event('medimate:notifications-refresh'));
        }}
      />
    </div>
  );
};
