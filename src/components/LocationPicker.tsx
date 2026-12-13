import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MapPin, Search, X } from 'lucide-react';
import MapView, { type MapHandle } from './MapView';
import { reversePlace, searchPlaces, type Place } from '../lib/geo';

export interface PickedLocation {
  lat: number | null;
  lng: number | null;
}

interface Props {
  value: PickedLocation;
  onChange: (v: PickedLocation) => void;
  /** Called with details from the geocoder so the form can pre-fill city/country (the user can still edit them). */
  onPlace?: (p: Place) => void;
  color?: string;
}

/** Search for a place or click the map to set a single marker. */
export default function LocationPicker({ value, onChange, onPlace, color = '#0f766e' }: Props) {
  const { t, i18n } = useTranslation();
  const mapRef = useRef<MapHandle>(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Place[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const markers = useMemo(
    () => (value.lat != null && value.lng != null ? [{ id: 'pin', lat: value.lat, lng: value.lng, color, title: t('contribute.pinSet') }] : []),
    [value.lat, value.lng, color, t],
  );

  async function doSearch(e?: React.FormEvent | React.KeyboardEvent) {
    e?.preventDefault();
    if (!query.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const r = await searchPlaces(query, i18n.language);
      setResults(r);
      if (!r.length) setError(t('explore.noPlaces'));
    } catch {
      setError(t('explore.placeError'));
    } finally {
      setBusy(false);
    }
  }

  function pick(p: Place) {
    setResults(null);
    onChange({ lat: p.lat, lng: p.lng });
    onPlace?.(p);
    if (p.bbox) mapRef.current?.fitBox(p.bbox[0], p.bbox[1], p.bbox[2], p.bbox[3]);
    else mapRef.current?.flyTo(p.lat, p.lng, 15);
  }

  async function onMapClick(lat: number, lng: number) {
    onChange({ lat, lng });
    try {
      const p = await reversePlace(lat, lng, i18n.language);
      if (p) onPlace?.({ ...p, lat, lng });
    } catch {
      /* reverse lookup is optional */
    }
  }

  return (
    <div className="picker">
      <div className="search-row">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void doSearch(e);
          }}
          placeholder={t('explore.searchPlaceholder')}
          aria-label={t('explore.searchPlaceholder')}
        />
        <button type="button" className="btn btn--secondary" onClick={() => void doSearch()} disabled={busy}>
          <Search size={15} /> {busy ? t('explore.searching') : t('explore.search')}
        </button>
      </div>
      {results && results.length > 0 && (
        <ul className="place-results">
          {results.map((p, i) => (
            <li key={i}>
              <button type="button" onClick={() => pick(p)}>
                <MapPin size={14} aria-hidden /> {p.label}
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <p className="hint hint--error">{error}</p>}
      <MapView
        ref={mapRef}
        markers={markers}
        cluster={false}
        onMapClick={(lat, lng) => void onMapClick(lat, lng)}
        className="map map--picker"
        initialCenter={value.lat != null && value.lng != null ? [value.lat, value.lng] : [20, 10]}
        initialZoom={value.lat != null ? 13 : 2}
        ariaLabel={t('contribute.mapLocation')}
      />
      <p className="hint">
        {value.lat != null && value.lng != null ? (
          <>
            <MapPin size={13} aria-hidden /> {t('contribute.pinSet')} ({value.lat.toFixed(4)}, {value.lng.toFixed(4)}){' '}
            <button type="button" className="link-btn" onClick={() => onChange({ lat: null, lng: null })}>
              <X size={13} /> {t('contribute.clearPin')}
            </button>
          </>
        ) : (
          t('contribute.noPin')
        )}
      </p>
    </div>
  );
}
