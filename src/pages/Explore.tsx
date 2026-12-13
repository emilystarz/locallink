import { useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronUp, LocateFixed, MapPin, Search } from 'lucide-react';
import MapView, { type Bounds, type MapHandle } from '../components/MapView';
import ResourceCard from '../components/ResourceCard';
import ResourceDetail from '../components/ResourceDetail';
import { useStore, usePublicResources } from '../lib/store';
import { CATEGORIES, type Category } from '../lib/types';
import { CATEGORY_META, CategoryIcon } from '../lib/categories';
import { distanceKm, searchPlaces, type Place } from '../lib/geo';
import { isClosed } from '../lib/format';

function inBounds(lat: number, lng: number, b: Bounds): boolean {
  if (lat < b.south || lat > b.north) return false;
  for (const k of [-360, 0, 360]) {
    const x = lng + k;
    if (x >= b.west && x <= b.east) return true;
  }
  return false;
}

export default function Explore() {
  const { t, i18n } = useTranslation();
  const { resources: all } = useStore();
  const resources = usePublicResources();
  const [params, setParams] = useSearchParams();
  const selectedId = params.get('r');
  const mapRef = useRef<MapHandle>(null);

  const [cats, setCats] = useState<Set<Category>>(() => new Set(CATEGORIES));
  const [showAI, setShowAI] = useState(true);
  const [showPeople, setShowPeople] = useState(true);
  const [showClosed, setShowClosed] = useState(false);
  const [bounds, setBounds] = useState<Bounds | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  const [query, setQuery] = useState('');
  const [places, setPlaces] = useState<Place[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [locError, setLocError] = useState<string | null>(null);

  const filtered = useMemo(
    () =>
      resources.filter(
        (r) =>
          cats.has(r.category) &&
          ((r.source_type === 'ai_found' && showAI) || (r.source_type === 'people_sent' && showPeople)) &&
          (showClosed || !isClosed(r)),
      ),
    [resources, cats, showAI, showPeople, showClosed],
  );

  const markers = useMemo(
    () =>
      filtered
        .filter((r) => r.lat != null && r.lng != null)
        .map((r) => ({ id: r.id, lat: r.lat!, lng: r.lng!, color: CATEGORY_META[r.category]?.color ?? '#475569', title: r.title, hollow: r.source_type === 'people_sent' })),
    [filtered],
  );

  const inView = useMemo(() => {
    if (!bounds) return [];
    return filtered
      .filter((r) => r.lat != null && r.lng != null && inBounds(r.lat, r.lng, bounds))
      .map((r) => ({ r, d: distanceKm(bounds.centerLat, bounds.centerLng, r.lat!, r.lng!) }))
      .sort((a, b) => a.d - b.d);
  }, [filtered, bounds]);

  const remoteNoPin = useMemo(() => filtered.filter((r) => r.lat == null || r.lng == null), [filtered]);
  const selected = selectedId ? all.find((r) => r.id === selectedId) ?? null : null;

  function select(id: string | null, fly = false) {
    const next = new URLSearchParams(params);
    if (id) next.set('r', id);
    else next.delete('r');
    setParams(next, { replace: !id });
    if (id) {
      setSheetOpen(true);
      const r = all.find((x) => x.id === id);
      if (fly && r?.lat != null && r.lng != null) mapRef.current?.flyTo(r.lat, r.lng, Math.max(bounds?.zoom ?? 4, 10));
    }
  }

  function toggleCat(c: Category) {
    setCats((s) => {
      const n = new Set(s);
      if (n.has(c)) n.delete(c);
      else n.add(c);
      return n;
    });
  }

  async function onSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!query.trim()) return;
    setSearching(true);
    setSearchError(null);
    setPlaces(null);
    try {
      const res = await searchPlaces(query, i18n.language);
      if (!res.length) setSearchError(t('explore.noPlaces'));
      else if (res.length === 1) goTo(res[0]);
      else setPlaces(res);
    } catch {
      setSearchError(t('explore.placeError'));
    } finally {
      setSearching(false);
    }
  }

  function goTo(p: Place) {
    setPlaces(null);
    if (p.bbox) mapRef.current?.fitBox(p.bbox[0], p.bbox[1], p.bbox[2], p.bbox[3]);
    else mapRef.current?.flyTo(p.lat, p.lng, 11);
  }

  function useMyLocation() {
    setLocError(null);
    if (!('geolocation' in navigator)) {
      setLocError(t('explore.locationDenied'));
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        mapRef.current?.flyTo(pos.coords.latitude, pos.coords.longitude, 11);
      },
      () => {
        setLocating(false);
        setLocError(t('explore.locationDenied'));
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 },
    );
  }

  return (
    <div className="explore">
      <aside className={`explore__panel${sheetOpen ? ' is-open' : ''}`} aria-label={t('explore.results')}>
        <button type="button" className="sheet-handle" onClick={() => setSheetOpen((v) => !v)} aria-expanded={sheetOpen}>
          {sheetOpen ? <ChevronDown size={18} /> : <ChevronUp size={18} />}
          {sheetOpen ? t('explore.showMap') : `${t('explore.showList')} · ${t('explore.inView', { count: inView.length })}`}
        </button>

        <div className="explore__scroll">
          {selected ? (
            <ResourceDetail resource={selected} onBack={() => select(null)} showFullPageLink />
          ) : (
            <>
              <h1 className="explore__title">{t('explore.title')}</h1>
              <form className="search-row" onSubmit={onSearch} role="search">
                <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('explore.searchPlaceholder')} aria-label={t('explore.searchPlaceholder')} />
                <button type="submit" className="btn" disabled={searching} aria-label={t('explore.search')}>
                  <Search size={16} /> <span className="hide-sm">{searching ? t('explore.searching') : t('explore.search')}</span>
                </button>
              </form>
              {places && (
                <ul className="place-results">
                  {places.map((p, i) => (
                    <li key={i}>
                      <button type="button" onClick={() => goTo(p)}>
                        <MapPin size={14} aria-hidden /> {p.label}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {searchError && <p className="hint hint--error">{searchError}</p>}
              <div className="locate">
                <button type="button" className="link-btn" onClick={useMyLocation} disabled={locating}>
                  <LocateFixed size={15} /> {locating ? t('explore.locating') : t('explore.useLocation')}
                </button>
                <span className="hint">{locError ?? t('explore.locationNote')}</span>
              </div>

              <fieldset className="filter-block">
                <legend>
                  {t('explore.categories')}
                  <span className="legend-actions">
                    <button type="button" className="link-btn" onClick={() => setCats(new Set(CATEGORIES))}>{t('explore.allOn')}</button>
                    <button type="button" className="link-btn" onClick={() => setCats(new Set())}>{t('explore.allOff')}</button>
                  </span>
                </legend>
                <div className="chips">
                  {CATEGORIES.map((c) => (
                    <button key={c} type="button" className={`chip${cats.has(c) ? ' chip--on' : ''}`} aria-pressed={cats.has(c)} onClick={() => toggleCat(c)} style={{ '--c': CATEGORY_META[c].color } as React.CSSProperties}>
                      <CategoryIcon category={c} size={14} /> {t(`category.${c}`)}
                    </button>
                  ))}
                </div>
              </fieldset>

              <fieldset className="filter-block">
                <legend>{t('explore.sources')}</legend>
                <label className="switch">
                  <input type="checkbox" checked={showAI} onChange={(e) => setShowAI(e.target.checked)} />
                  <span className="switch__track" aria-hidden />
                  <span>{t('source.ai_found')}</span>
                </label>
                <label className="switch">
                  <input type="checkbox" checked={showPeople} onChange={(e) => setShowPeople(e.target.checked)} />
                  <span className="switch__track" aria-hidden />
                  <span>{t('source.people_sent')}</span>
                </label>
                <label className="checkbox">
                  <input type="checkbox" checked={showClosed} onChange={(e) => setShowClosed(e.target.checked)} />
                  {t('explore.showClosed')}
                </label>
                <p className="hint legend-line">
                  <span className="ll-pin ll-pin--inline" style={{ '--c': '#0f766e' } as React.CSSProperties} />
                  <span className="ll-pin ll-pin--inline ll-pin--hollow" style={{ '--c': '#0f766e' } as React.CSSProperties} /> {t('explore.legend')}
                </p>
              </fieldset>

              <h2 className="results-title">{t('explore.inView', { count: inView.length })}</h2>
              {inView.length === 0 && <p className="muted">{t('explore.nothingHere')}</p>}
              <div className="card-list">
                {inView.slice(0, 80).map(({ r, d }) => (
                  <ResourceCard key={r.id} resource={r} distanceKm={bounds && bounds.zoom >= 6 ? d : null} onClick={() => select(r.id, true)} />
                ))}
              </div>
              {inView.length > 80 && <p className="hint">{t('explore.zoomHint')}</p>}

              {remoteNoPin.length > 0 && (
                <>
                  <h2 className="results-title">{t('explore.remoteTitle')}</h2>
                  <div className="card-list">
                    {remoteNoPin.slice(0, 30).map((r) => (
                      <ResourceCard key={r.id} resource={r} onClick={() => select(r.id)} />
                    ))}
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </aside>
      <div className="explore__map">
        <MapView ref={mapRef} markers={markers} selectedId={selectedId} onSelect={(id) => select(id)} onBoundsChange={setBounds} ariaLabel={t('explore.title')} />
      </div>
    </div>
  );
}
