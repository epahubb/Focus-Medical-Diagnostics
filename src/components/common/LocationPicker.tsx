import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { LocateFixed, MapPin } from 'lucide-react';
import { isValidCoordinate } from '../../utils/geo';

interface LocationPickerProps {
  latitude?: number | null;
  longitude?: number | null;
  onChange: (latitude: number, longitude: number, source: 'browser' | 'map_pin' | 'manual') => void;
  label?: string;
  heightClass?: string;
}

const GHANA_CENTER: [number, number] = [7.9465, -1.0232];

/**
 * Browser geolocation plus an OpenStreetMap pin. The pin is the authoritative
 * facility entrance location; browser geolocation is only a starting point.
 */
export const LocationPicker: React.FC<LocationPickerProps> = ({
  latitude,
  longitude,
  onChange,
  label = 'Facility location',
  heightClass = 'h-64'
}) => {
  const mapElementRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const [locating, setLocating] = useState(false);
  const [notice, setNotice] = useState('');
  const [manualLat, setManualLat] = useState(latitude?.toString() || '');
  const [manualLng, setManualLng] = useState(longitude?.toString() || '');

  const hasCoordinates =
    typeof latitude === 'number' &&
    typeof longitude === 'number' &&
    isValidCoordinate(latitude, longitude);

  useEffect(() => {
    if (!mapElementRef.current || mapRef.current) return;
    // React StrictMode can remount effects; guard against a container that
    // Leaflet has already initialised.
    if ((mapElementRef.current as unknown as { _leaflet_id?: number })._leaflet_id) return;
    const map = L.map(mapElementRef.current, {
      center: hasCoordinates ? [latitude!, longitude!] : GHANA_CENTER,
      zoom: hasCoordinates ? 16 : 7,
      scrollWheelZoom: true
    });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors'
    }).addTo(map);

    const marker = L.marker(hasCoordinates ? [latitude!, longitude!] : GHANA_CENTER, {
      draggable: true,
      icon: L.divIcon({
        className: 'teapcare-map-pin',
        html: '<div style="width:26px;height:26px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:#0f766e;border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.35)"></div>',
        iconSize: [26, 26],
        iconAnchor: [13, 26]
      })
    }).addTo(map);

    const apply = (lat: number, lng: number) => {
      if (!isValidCoordinate(lat, lng)) return;
      marker.setLatLng([lat, lng]);
      setManualLat(lat.toFixed(6));
      setManualLng(lng.toFixed(6));
      onChange(Number(lat.toFixed(6)), Number(lng.toFixed(6)), 'map_pin');
    };

    marker.on('dragend', () => {
      const point = marker.getLatLng();
      apply(point.lat, point.lng);
    });
    map.on('click', (event: L.LeafletMouseEvent) => {
      apply(event.latlng.lat, event.latlng.lng);
    });

    mapRef.current = map;
    markerRef.current = marker;
    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
    // Initialization is intentional once; coordinate updates are handled below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!markerRef.current || !mapRef.current || !hasCoordinates) return;
    markerRef.current.setLatLng([latitude!, longitude!]);
    mapRef.current.setView([latitude!, longitude!], Math.max(mapRef.current.getZoom(), 15));
    setManualLat(latitude!.toFixed(6));
    setManualLng(longitude!.toFixed(6));
  }, [latitude, longitude, hasCoordinates]);

  const useCurrentLocation = () => {
    if (!navigator.geolocation) {
      setNotice('This browser does not support device location.');
      return;
    }
    setLocating(true);
    setNotice('');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = Number(position.coords.latitude.toFixed(6));
        const lng = Number(position.coords.longitude.toFixed(6));
        setLocating(false);
        setNotice('Location captured. Drag the pin to the exact facility entrance.');
        onChange(lat, lng, 'browser');
        markerRef.current?.setLatLng([lat, lng]);
        mapRef.current?.setView([lat, lng], 16);
        setManualLat(lat.toFixed(6));
        setManualLng(lng.toFixed(6));
      },
      (error) => {
        setLocating(false);
        setNotice(
          error.code === error.PERMISSION_DENIED
            ? 'Location permission was denied. You can place the pin manually.'
            : 'Could not read device location. Place the pin manually.'
        );
      },
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 60_000 }
    );
  };

  const applyManual = () => {
    const lat = Number(manualLat);
    const lng = Number(manualLng);
    if (!isValidCoordinate(lat, lng)) {
      setNotice('Enter a valid latitude (-90 to 90) and longitude (-180 to 180).');
      return;
    }
    setNotice('Coordinates applied.');
    onChange(Number(lat.toFixed(6)), Number(lng.toFixed(6)), 'manual');
    markerRef.current?.setLatLng([lat, lng]);
    mapRef.current?.setView([lat, lng], 16);
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="block text-xs font-bold text-slate-800">{label}</span>
          <span className="block text-[11px] text-slate-500">
            Use device location, then drag the pin to the exact entrance.
          </span>
        </div>
        <button
          type="button"
          onClick={useCurrentLocation}
          disabled={locating}
          className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-3 py-1.5 text-[11px] font-bold text-teal-800 hover:bg-teal-100 disabled:opacity-60"
        >
          <LocateFixed className="h-3.5 w-3.5" />
          {locating ? 'Locating…' : 'Use my location'}
        </button>
      </div>

      <div
        ref={mapElementRef}
        className={`${heightClass} w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100`}
        aria-label="Facility location map"
      />

      <div className="grid grid-cols-2 gap-2">
        <label className="text-[10px] font-semibold text-slate-500">
          Latitude
          <input
            value={manualLat}
            onChange={(e) => setManualLat(e.target.value)}
            inputMode="decimal"
            className="mt-0.5 w-full rounded-lg border border-slate-200 px-2 py-1.5 font-mono text-[11px]"
            placeholder="5.603700"
          />
        </label>
        <label className="text-[10px] font-semibold text-slate-500">
          Longitude
          <input
            value={manualLng}
            onChange={(e) => setManualLng(e.target.value)}
            inputMode="decimal"
            className="mt-0.5 w-full rounded-lg border border-slate-200 px-2 py-1.5 font-mono text-[11px]"
            placeholder="-0.187000"
          />
        </label>
      </div>
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1 text-[10px] text-slate-500">
          <MapPin className="h-3 w-3" />
          {hasCoordinates
            ? `${latitude!.toFixed(5)}, ${longitude!.toFixed(5)}`
            : 'No coordinates selected'}
        </span>
        <button
          type="button"
          onClick={applyManual}
          className="rounded-lg border border-slate-200 px-2.5 py-1 text-[10px] font-semibold text-slate-700 hover:bg-slate-50"
        >
          Apply coordinates
        </button>
      </div>
      {notice && <p className="text-[10px] text-slate-500">{notice}</p>}
    </div>
  );
};
