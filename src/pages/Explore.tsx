import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronUp, LocateFixed, MapPin, Search, SlidersHorizontal } from 'lucide-react';
import FilterPanel from '../components/FilterPanel';
import { activeFilterCount, applyFilters, readFilters, writeFilter, type FilterState } from '../lib/filters';
import MapView, { type Bounds, type MapHandle } from '../components/MapView';
import ResourceCard from '../components/ResourceCard';
import ResourceDetail from '../components/ResourceDetail';
import { useStore, usePublicResources } from '../lib/store';
import { placeLoader, useMapPlaces } from '../lib/mapData';
import { CATEGORY_META } from '../lib/categories';
import { distanceKm, searchPlaces, type Place } from '../lib/geo';
import { isClosed } from '../lib/format';
import { isMappable } from '../lib/opportunity';
import { kindOf, LISTING_TYPES } from '../lib/types';
import { Globe2 } from 'lucide-react';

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
  const { resources: stored, organizations } = useStore();
  const storedPublic = usePublicResources();
  const [params, setParams] = useSearchParams();
  const selectedId = params.get('r');
  const mapRef = useRef<MapHandle>(null);

  const [showAI, setShowAI] = useState(true);
  const [showPeople, setShowPeople] = useState(true);
  const [showClosed, setShowClosed] = useState(false);
  const [bounds, setBounds] = useState<Bounds | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [view, setView] = useState<'area' | 'all'>('area');

  const [query, setQuery] = useState('');
  const [places, setPlaces] = useState<Place[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [locError, setLocError] = useState<string | null>(null);

  const f = readFilters(params);
  // Places (toilets, libraries, computer centres…) are loaded for the visible area only; other listings come from the store.
  const placeSnap = useMapPlaces(bounds, f.layers);
  const all = useMemo(() => {
    const m = new Map(stored.map((r) => [r.id, r]));
    for (const r of placeSnap.records) if (!m.has(r.id)) m.set(r.id, r);
    return [...m.values()];
  }, [stored, placeSnap.records]);
  const resources = useMemo(() => (placeSnap.records.length ? all.filter((r) => !r.hidden) : storedPublic), [all, storedPublic, placeSnap.records.length]);
  const setFilter = (key: keyof FilterState, value: unknown) => setParams(writeFilter(params, key, value), { replace: true });
  const resetFilters = () => {
    const next = new URLSearchParams();
    if (selectedId) next.set('r', selectedId);
    setParams(next, { replace: true });
  };
  const orgName = useMemo(() => new Map(organizations.map((o) => [o.id, o.name])), [organizations]);
  const fKey = params.toString().replace(/(^|&)r=[^&]*/, '');

  // Source toggles and "show closed" apply first; the shared filters (type, subject, age, grade, country…) apply on top.
  const base = useMemo(
    () => resources.filter((r) => ((r.source_type === 'ai_found' && showAI) || (r.source_type === 'people_sent' && showPeople)) && (showClosed || !isClosed(r))),
    [resources, showAI, showPeople, showClosed],
  );
  const filtered = useMemo(
    () => applyFilters(base, f, { orgName, categoryLabel: (c) => t(`category.${c}`) }).map((x) => x.r),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [base, fKey, orgName, t],
  );
  // Remote listings matching the same filters, ignoring the format choice (they live on the Remote page).
  const remoteCount = useMemo(
    () => applyFilters(base, { ...f, formats: [] }, { orgName, categoryLabel: (c) => t(`category.${c}`) }).filter((x) => x.r.mode === 'remote').length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [base, fKey, orgName, t],
  );
  // Physical listings: pinned ones plus services that cover a whole region/country or keep their address confidential.
  const physicalBase = useMemo(() => base.filter((r) => r.mode !== 'remote'), [base]);
  const allMatches = useMemo(() => filtered.filter((r) => r.mode !== 'remote'), [filtered]);
  const unpinned = useMemo(() => allMatches.filter((r) => !isMappable(r)), [allMatches]);
  const activeFilters = activeFilterCount(f);

  const markers = useMemo(
    () =>
      filtered
        .filter(isMappable)
        .map((r) => ({ id: r.id, lat: r.lat!, lng: r.lng!, color: CATEGORY_META[r.category]?.color ?? '#475569', title: r.title, hollow: r.source_type === 'people_sent', hybrid: r.mode === 'hybrid', kind: r.listing_type ?? kindOf(r.category) })),
    [filtered],
  );

  // Licence notices for the sources whose records are on the map, plus a link to every source's terms.
  const dataAttribution = useMemo(() => {
    const odbl = new Set<string>();
    for (const r of filtered) if (r.lat != null && r.source_license && /odbl|open database/i.test(r.source_license)) odbl.add(r.source_key ?? '');
    const esc = (x: string) => x.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
    const parts = [`<a href="#/sources">${esc(t('x.sourcesLink'))}</a>`];
    if (odbl.size) parts.push(esc(t('x.mapOdbl')));
    return parts.join(' · ');
  }, [filtered, t]);

  const inView = useMemo(() => {
    if (!bounds) return [];
    return filtered
      .filter((r) => isMappable(r) && inBounds(r.lat!, r.lng!, bounds))
      .map((r) => ({ r, d: distanceKm(bounds.centerLat, bounds.centerLng, r.lat!, r.lng!) }))
      .sort((a, b) => a.d - b.d);
  }, [filtered, bounds]);

  // the list shows up to 80 nearby places: fetch their descriptions in one request (tiles carry marker fields only)
  const listIds = useMemo(() => inView.slice(0, 80).filter(({ r }) => r.listing_type === 'place').map(({ r }) => r.id).join(','), [inView]);
  useEffect(() => {
    if (!listIds) return;
    const t = setTimeout(() => void placeLoader.fetchSummaries(listIds.split(',')), 300);
    return () => clearTimeout(t);
  }, [listIds]);

  const selected = selectedId ? all.find((r) => r.id === selectedId) ?? null : null;
  // a place opened from a link may be outside the loaded area: fetch it on its own
  // map tiles carry only the columns the map needs: fetch the full place record when one is opened
  useEffect(() => {
    if (selectedId && (!selected || (selected.listing_type === 'place' && !placeLoader.full.has(selectedId) && !stored.some((r) => r.id === selectedId)))) void placeLoader.fetchOne(selectedId);
  }, [selectedId, selected, stored]);
  const bubbleLabel = useMemo(() => (n: number) => t('map.denseBubble', { count: n }), [t]);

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

              <details className="filter-block map-filters" open>
                <summary>
                  <SlidersHorizontal size={15} aria-hidden /> {t('map.filters')}{activeFilters ? ` (${activeFilters})` : ''}
                </summary>
                <FilterPanel list={physicalBase} f={f} set={setFilter} reset={resetFilters} variant="map" className="map-filters__panel" />
              </details>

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
                  <br /><span className="ll-pin ll-pin--inline ll-pin--hybrid" style={{ '--c': '#0f766e' } as React.CSSProperties} /> {t('map.hybridLegend')}
                </p>
                <p className="hint legend-shapes">
                  {LISTING_TYPES.map((k) => (
                    <span key={k}><span className={`ll-pin ll-pin--inline ll-pin--k-${k}`} style={{ '--c': '#475569' } as React.CSSProperties} /> {t(`kind.${k}`)}</span>
                  ))}
                </p>
              </fieldset>

              <div className="view-toggle" role="group" aria-label={t('map.viewLabel')}>
                <button type="button" aria-pressed={view === 'area'} onClick={() => setView('area')}>{t('map.viewArea')}</button>
                <button type="button" aria-pressed={view === 'all'} onClick={() => setView('all')}>{t('map.viewAll', { count: allMatches.length })}</button>
              </div>
              {view === 'area' ? (
                <>
                  <h2 className="results-title">{t('explore.inView', { count: inView.length })}</h2>
                  {inView.length === 0 && <p className="muted">{t('explore.nothingHere')}</p>}
                  <div className="card-list">
                    {inView.slice(0, 80).map(({ r, d }) => (
                      <ResourceCard key={r.id} resource={r} distanceKm={bounds && bounds.zoom >= 6 ? d : null} onClick={() => select(r.id, true)} />
                    ))}
                  </div>
                  {inView.length > 80 && <p className="hint">{t('explore.zoomHint')}</p>}
                  {unpinned.length > 0 && (
                    <button type="button" className="link-btn" onClick={() => setView('all')}>{t('map.unpinnedLink', { count: unpinned.length })}</button>
                  )}
                </>
              ) : (
                <>
                  <h2 className="results-title">{t('map.allTitle', { count: allMatches.length })}</h2>
                  {allMatches.length === 0 && <p className="muted">{t('explore.nothingHere')}</p>}
                  <div className="card-list">
                    {allMatches.slice(0, 200).map((r) => (
                      <ResourceCard key={r.id} resource={r} onClick={() => select(r.id, isMappable(r))} />
                    ))}
                  </div>
                  {allMatches.length > 200 && <p className="hint">{t('map.refineHint')}</p>}
                  <p className="hint">{t('map.placesLoadedNote')}</p>
                  {unpinned.length > 0 && <p className="hint">{t('map.unpinnedNote')}</p>}
                </>
              )}

              {remoteCount > 0 && (
                <a className="remote-link" href="#/remote">
                  <Globe2 size={18} aria-hidden />
                  <span><strong>{t('explore.remoteLink', { count: remoteCount })}</strong><br /><span className="hint">{t('explore.remoteLinkHint')}</span></span>
                </a>
              )}
            </>
          )}
        </div>
      </aside>
      <div className="explore__map">
        <MapView ref={mapRef} markers={markers} selectedId={selectedId} onSelect={(id) => select(id)} onBoundsChange={setBounds} ariaLabel={t('explore.title')} dataAttribution={dataAttribution}
          bubbles={placeSnap.dense} bubbleLabel={bubbleLabel} />
        {(placeSnap.loading || placeSnap.error || placeSnap.dense.length > 0) && (
          <div className="map-status" role="status" aria-live="polite">
            {placeSnap.loading && <span>{t('map.loadingArea')}</span>}
            {!placeSnap.loading && placeSnap.dense.length > 0 && <span>{t('map.denseHint')}</span>}
            {placeSnap.error && (
              <span>{t('map.loadError')} <button type="button" className="link-btn" onClick={() => placeLoader.retryErrors()}>{t('banner.retry')}</button></span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
