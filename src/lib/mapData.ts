// Loads place listings (toilets, libraries, computer centres…) for the visible map area only.
//
// The world is cut into fixed web-map tiles at three fetch levels (z3, z6, z9). For the visible bounds the loader
// picks one level from the map zoom, works out which tiles are not loaded yet (a loaded parent tile covers its
// children), and asks the database for the places inside each tile, page by page. A tile with more places than
// its level's cap (TILE_CAPS) is not downloaded: it becomes a "dense" tile that the map shows as a count bubble ("zoom in"), so
// nothing is silently dropped by a fixed query limit. Requests are debounced, de-duplicated (a tile is fetched
// once), run at most MAX_PARALLEL at a time, and old tiles are evicted when too many places are in memory.
// Optional-layer places (e.g. drinking fountains) live in separate tiles that are only fetched when the visitor
// turns the layer on. Non-place listings (opportunities, services…) are still loaded by the store.
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { supabase } from './supabase';
import { normalizeResource } from './store';
import { PLACE_CATEGORIES, type Resource } from './types';
import type { Bounds } from '../components/MapView';

export { PLACE_CATEGORIES };
const PAGE = 1000; // Supabase's default maximum rows per request
// More places than this in one tile → count bubble instead of pins. Coarse tiles (zoomed far out) only fetch
// counts unless the area is nearly empty, so a world view never downloads tens of thousands of rows.
export const TILE_CAPS: Record<number, number> = { 3: 50, 6: 800, 9: 3000, 12: 5000 };
const MAX_PARALLEL = 6;
/** A coarse tile with at most this many places (per the counts file) is loaded whole instead of as finer tiles. */
const SPARSE_ROWS = 500;
const MAX_RECORDS = 12000; // evict tiles away from the view above this many places in memory
const DEBOUNCE_MS = 250;
const LEVELS = [3, 6, 9, 12];
// Columns the map, list cards and filters need. The full record is fetched when a listing is opened.
// Marker payload: only what the map, the filters and a list card's first line need. Descriptions and every
// opportunity-only field stay on the server; the visible list fetches descriptions in one small request
// (`fetchSummaries`) and a selected place fetches its full record (`fetchOne`).
const MAP_COLUMNS = ['id', 'title', 'category', 'subcategory', 'lat', 'lng', 'mode', 'listing_type', 'map_layer',
  'source_type', 'verification_status', 'availability', 'is_expired', 'hidden', 'cost_type', 'accessibility', 'open_24_7',
  'audiences', 'access_methods', 'recurrence', 'appointment', 'country_code', 'region', 'city', 'address_public', 'hours_text',
  'organization_id', 'location_precision', 'source_key', 'language', 'created_at', 'recommendation_count'].join(',');

export type Layer = 'main' | 'optional';
export interface DenseTile { key: string; layer: Layer; count: number; south: number; north: number; west: number; east: number; lat: number; lng: number }
interface TileState { status: 'loading' | 'loaded' | 'dense' | 'error'; ids: string[]; count?: number; layer: Layer; z: number; x: number; y: number }
export interface LoaderStats { requests: number; rows: number; tilesLoaded: number; tilesDense: number; tilesError: number; inFlight: number; queued: number }

export function fetchLevel(zoom: number): number {
  return zoom <= 4 ? LEVELS[0] : zoom <= 7 ? LEVELS[1] : zoom <= 11 ? LEVELS[2] : LEVELS[3];
}
const lon2x = (lng: number, z: number) => Math.floor(((lng + 180) / 360) * 2 ** z);
const lat2y = (lat: number, z: number) => {
  const r = (Math.max(-85.0511, Math.min(85.0511, lat)) * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z);
};
const x2lon = (x: number, z: number) => (x / 2 ** z) * 360 - 180;
const y2lat = (y: number, z: number) => { const n = Math.PI - (2 * Math.PI * y) / 2 ** z; return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))); };
export function tileBox(z: number, x: number, y: number) {
  return { west: x2lon(x, z), east: x2lon(x + 1, z), north: y2lat(y, z), south: y2lat(y + 1, z) };
}
/** Tiles at level z that cover the bounds (longitudes wrapped into −180…180). */
export function tilesFor(b: Pick<Bounds, 'south' | 'north' | 'west' | 'east'>, z: number): [number, number][] {
  const n = 2 ** z;
  const out = new Map<string, [number, number]>();
  const west = Math.max(b.west, -540), east = Math.min(b.east, 540);
  const span = east - west >= 360 ? [[-180, 180]] : [[west, east]];
  const y0 = lat2y(b.north, z), y1 = lat2y(b.south, z);
  for (const [w, e] of span) {
    for (let xi = lon2x(w, z); xi <= lon2x(Math.min(e, w + 360) - 1e-9, z); xi++) {
      const x = ((xi % n) + n) % n;
      for (let y = Math.max(0, y0); y <= Math.min(n - 1, y1); y++) out.set(`${x}:${y}`, [x, y]);
    }
  }
  return [...out.values()];
}

type Listener = () => void;

export class PlaceLoader {
  records = new Map<string, Resource>();
  tiles = new Map<string, TileState>();
  stats: LoaderStats = { requests: 0, rows: 0, tilesLoaded: 0, tilesDense: 0, tilesError: 0, inFlight: 0, queued: 0 };
  private hasLayerColumn: boolean | null = null;
  private lightColumns = true; // falls back to * on a database without the newer columns
  full = new Set<string>(); // ids whose complete record has been fetched
  private queue: { key: string; z: number; x: number; y: number; layer: Layer }[] = [];
  private listeners = new Set<Listener>();
  private version = 0;
  private snapshot: { version: number; records: Resource[]; dense: DenseTile[]; loading: boolean; error: boolean } = { version: 0, records: [], dense: [], loading: false, error: false };
  private view: { b: Bounds; layers: Layer[] } | null = null;

  subscribe = (l: Listener) => { this.listeners.add(l); return () => this.listeners.delete(l); };
  getSnapshot = () => this.snapshot;
  private emit() {
    this.version++;
    const visible = this.view;
    const dense: DenseTile[] = [];
    for (const [key, t] of this.tiles) {
      if (t.status !== 'dense' || !visible || !visible.layers.includes(t.layer)) continue;
      const box = tileBox(t.z, t.x, t.y);
      if (box.north < visible.b.south || box.south > visible.b.north) continue;
      dense.push({ key, layer: t.layer, count: t.count ?? 0, ...box, lat: (box.north + box.south) / 2, lng: (box.west + box.east) / 2 });
    }
    const loading = this.stats.inFlight + this.queue.length > 0;
    const error = [...this.tiles.values()].some((t) => t.status === 'error');
    this.snapshot = { version: this.version, records: [...this.records.values()], dense, loading, error };
    this.listeners.forEach((l) => l());
  }

  private key(z: number, x: number, y: number, layer: Layer) { return `${layer}/${z}/${x}/${y}`; }
  /** A tile is covered when it, or a loaded ancestor at a coarser fetch level, is loaded. */
  private covered(z: number, x: number, y: number, layer: Layer): TileState | null {
    for (const lz of LEVELS) {
      if (lz > z) break;
      const f = 2 ** (z - lz);
      const t = this.tiles.get(this.key(lz, Math.floor(x / f), Math.floor(y / f), layer));
      if (t && (t.status === 'loaded' || t.status === 'loading')) return t;
      if (lz === z && t) return t; // dense or error at this level: don't refetch automatically
    }
    return null;
  }

  /** Precomputed counts for coarse tiles (written at deploy by scripts/build-tile-counts.mjs). Saves one count request
   *  per tile on far-out views. Ignored when missing or older than 7 days; finer levels always query the database. */
  /** The counts file once loaded (undefined while loading, null when missing or not trusted). */
  private counts: { levels: number[]; counts: Record<string, number> } | null | undefined = undefined;
  private countsFile: Promise<{ levels: number[]; counts: Record<string, number> } | null> | null = null;
  private loadCountsFile() {
    if (!this.countsFile) this.countsFile = fetch(`${import.meta.env.BASE_URL ?? '/'}tile-counts.json`, { cache: 'no-cache' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => (j && Date.now() - Date.parse(j.generated) < 7 * 86400e3 ? j : null))
      .then((j) => (j ? this.addRecentPlaces(j) : null))
      .then((j) => { this.counts = j; return j; })
      .catch(() => { this.counts = null; return null; });
    return this.countsFile;
  }

  /** Places added since the counts file was written (e.g. a community submission) are counted in with one small
   *  request, so they show at far zoom before the next deploy. If that request fails the file is not trusted. */
  private async addRecentPlaces(file: { generated: string; levels: number[]; counts: Record<string, number> }) {
    if (!supabase) return file;
    this.stats.requests++;
    const { data, error } = await supabase.from('resources').select('lat,lng' + (this.hasLayerColumn === false ? '' : ',map_layer'))
      .in('category', PLACE_CATEGORIES as unknown as string[]).neq('mode', 'remote').not('lat', 'is', null)
      .gt('created_at', file.generated).limit(1000);
    if (error) return null;
    const rows = (data ?? []) as unknown as { lat: number; lng: number; map_layer?: Layer }[];
    if (rows.length >= 1000) return null; // too many changes since the deploy: count live instead
    const counts = { ...file.counts };
    for (const r of rows) for (const z of file.levels) {
      const k = this.key(z, lon2x(r.lng, z), lat2y(r.lat, z), r.map_layer ?? 'main');
      counts[k] = (counts[k] ?? 0) + 1;
    }
    return { ...file, counts };
  }

  /** Make sure the places for these bounds are loaded (or counted). */
  request(b: Bounds, layers: Layer[]) {
    this.view = { b, layers };
    if (!supabase) return;
    const z = fetchLevel(b.zoom);
    for (const layer of layers) {
      for (const [x0, y0] of tilesFor(b, z)) {
        // a dense parent means this area must be loaded at a finer level, which is what z already is
        if (this.covered(z, x0, y0, layer)) continue;
        // Sparse areas: when the counts file shows that a larger tile holds only a few places, load that tile once
        // instead of dozens of small ones (oceans, deserts, rural areas at zoom 8–14).
        let [tz, x, y] = [z, x0, y0];
        if (this.counts) {
          for (const lz of [...this.counts.levels].sort((a, c) => a - c)) {
            if (lz >= z) break;
            const f = 2 ** (z - lz), ax = Math.floor(x0 / f), ay = Math.floor(y0 / f);
            if ((this.counts.counts[this.key(lz, ax, ay, layer)] ?? 0) <= SPARSE_ROWS) { [tz, x, y] = [lz, ax, ay]; break; }
          }
        }
        if (tz !== z && this.covered(tz, x, y, layer)) continue;
        const key = this.key(tz, x, y, layer);
        this.tiles.set(key, { status: 'loading', ids: [], layer, z: tz, x, y });
        this.queue.push({ key, z: tz, x, y, layer });
      }
    }
    this.stats.queued = this.queue.length;
    this.pump();
    this.evict(b);
    this.emit();
  }

  retryErrors() {
    for (const [k, t] of this.tiles) if (t.status === 'error') this.tiles.delete(k);
    if (this.view) this.request(this.view.b, this.view.layers);
  }

  private pump() {
    while (this.stats.inFlight < MAX_PARALLEL && this.queue.length) {
      const job = this.queue.shift()!;
      this.stats.inFlight++;
      this.stats.queued = this.queue.length;
      void this.load(job).finally(() => {
        this.stats.inFlight--;
        this.pump();
        this.emit();
      });
    }
  }

  private query(job: { z: number; x: number; y: number; layer: Layer }, from: number, withLayer: boolean, countOnly = false) {
    const box = tileBox(job.z, job.x, job.y);
    let q = supabase!.from('resources').select(countOnly ? 'id' : this.lightColumns ? MAP_COLUMNS : '*', { count: from === 0 ? 'exact' : undefined, head: countOnly })
      .in('category', PLACE_CATEGORIES as unknown as string[])
      .gte('lat', box.south).lt('lat', box.north).gte('lng', box.west).lt('lng', box.east)
      .neq('mode', 'remote');
    if (withLayer) q = q.eq('map_layer', job.layer);
    return countOnly ? q : q.order('id').range(from, from + PAGE - 1);
  }

  /** Runs a tile query, adapting once to an older database: first drop the light column list (missing newer
   *  columns), then drop the map_layer filter (no optional layer before migration 005). */
  private async run(job: { z: number; x: number; y: number; layer: Layer }, from: number, countOnly: boolean) {
    for (;;) {
      this.stats.requests++;
      const res = await this.query(job, from, this.hasLayerColumn !== false, countOnly);
      if (!res.error) { if (this.hasLayerColumn === null) this.hasLayerColumn = true; return res; }
      const msg = res.error.message ?? '';
      if (/map_layer/.test(msg) && this.hasLayerColumn !== false) { this.hasLayerColumn = false; this.lightColumns = false; continue; }
      if (/column/i.test(msg) && this.lightColumns && !countOnly) { this.lightColumns = false; continue; }
      throw res.error;
    }
  }

  /** Once per page: which columns does this database have? (HEAD count requests carry no error text to adapt on.) */
  private schemaProbe: Promise<void> | null = null;
  private ensureSchema() {
    this.schemaProbe ??= (async () => {
      const a = await supabase!.from('resources').select('id,map_layer').limit(1);
      this.hasLayerColumn = !a.error;
      const b = await supabase!.from('resources').select(MAP_COLUMNS).limit(1);
      this.lightColumns = !b.error;
      this.stats.requests += 2;
    })().catch(() => { this.hasLayerColumn = false; this.lightColumns = false; });
    return this.schemaProbe;
  }

  private async load(job: { key: string; z: number; x: number; y: number; layer: Layer }) {
    const state = this.tiles.get(job.key)!;
    try {
      await this.ensureSchema();
      if (this.hasLayerColumn === false && job.layer === 'optional') { state.status = 'loaded'; return; } // no optional layer before migration 005
      const cap = TILE_CAPS[job.z] ?? 5000;
      const countFirst = job.z < LEVELS[LEVELS.length - 1]; // coarse tiles: ask for the count before any rows
      // An ancestor tile that the counts file says is empty means this finer tile is empty too: no request needed
      // (an empty ocean or desert at zoom 8–14 otherwise costs one request per tile).
      const anyFile = await this.loadCountsFile();
      if (anyFile) {
        for (const lz of anyFile.levels) {
          if (lz >= job.z) continue;
          const f = 2 ** (job.z - lz);
          if ((anyFile.counts[this.key(lz, Math.floor(job.x / f), Math.floor(job.y / f), job.layer)] ?? 0) === 0) {
            state.status = 'loaded'; this.stats.tilesLoaded++; return;
          }
        }
      }
      const file = countFirst ? anyFile : null;
      if (file && file.levels.includes(job.z)) {
        const known = file.counts[job.key] ?? 0;
        if (known === 0) { state.status = 'loaded'; this.stats.tilesLoaded++; return; }
        if (known > cap) { state.status = 'dense'; state.count = known; this.stats.tilesDense++; return; }
      }
      const knownCount = file && file.levels.includes(job.z) ? (file.counts[job.key] ?? 0) : null;
      let res = await this.run(job, 0, countFirst && knownCount == null);
      if (this.hasLayerColumn === false && job.layer === 'optional') { state.status = 'loaded'; return; }
      const count = knownCount != null && countFirst ? Math.max(knownCount, (res.data ?? []).length) : res.count ?? (res.data ?? []).length;
      if (count > cap) { state.status = 'dense'; state.count = count; this.stats.tilesDense++; return; }
      if (countFirst && knownCount == null) res = count > 0 ? await this.run(job, 0, false) : res;
      const rows = count === 0 ? [] : [...((res.data as unknown[] | null) ?? [])];
      for (let from = PAGE; rows.length < count; from += PAGE) {
        const more = await this.run(job, from, false);
        if (!more.data?.length) break;
        rows.push(...(more.data as unknown[]));
      }
      for (const r of rows) {
        const rec = normalizeResource(r as Partial<Resource>);
        this.records.set(rec.id, rec);
        state.ids.push(rec.id);
      }
      this.stats.rows += rows.length;
      state.status = 'loaded'; this.stats.tilesLoaded++;
    } catch (e) {
      console.warn('LocalLink: could not load places for map tile', job.key, e);
      state.status = 'error'; this.stats.tilesError++;
    }
  }

  /** Above MAX_RECORDS, drop loaded tiles that are far from the current view. */
  private evict(b: Bounds) {
    if (this.records.size <= MAX_RECORDS) return;
    const cLat = (b.north + b.south) / 2, cLng = (b.east + b.west) / 2;
    const loaded = [...this.tiles.entries()].filter(([, t]) => t.status === 'loaded')
      .map(([k, t]) => { const box = tileBox(t.z, t.x, t.y); return { k, t, d: Math.hypot((box.north + box.south) / 2 - cLat, (box.east + box.west) / 2 - cLng) }; })
      .sort((a, b2) => b2.d - a.d);
    const keep = new Set<string>();
    for (const { k, t } of loaded) {
      if (this.records.size <= MAX_RECORDS * 0.7) break;
      this.tiles.delete(k);
      for (const id of t.ids) this.records.delete(id);
    }
    for (const t of this.tiles.values()) t.ids.forEach((id) => keep.add(id));
    for (const id of [...this.records.keys()]) if (!keep.has(id)) this.records.delete(id);
  }

  /** Descriptions for the places a list is about to show (one request for up to 80 ids). */
  summaries = new Set<string>();
  private summaryInFlight = new Set<string>();
  async fetchSummaries(ids: string[]) {
    if (!supabase || !this.lightColumns) return;
    const need = ids.filter((id) => this.records.has(id) && !this.full.has(id) && !this.summaries.has(id) && !this.summaryInFlight.has(id)).slice(0, 80);
    if (!need.length) return;
    need.forEach((id) => this.summaryInFlight.add(id));
    try {
      this.stats.requests++;
      const { data } = await supabase.from('resources').select('id,description').in('id', need);
      for (const row of (data ?? []) as { id: string; description: string }[]) {
        const rec = this.records.get(row.id);
        if (rec) this.records.set(row.id, { ...rec, description: row.description });
        this.summaries.add(row.id);
      }
      this.emit();
    } finally { need.forEach((id) => this.summaryInFlight.delete(id)); }
  }

  /** The complete record of a place (map tiles hold only the columns the map needs). */
  async fetchOne(id: string): Promise<Resource | null> {
    const hit = this.records.get(id);
    if ((hit && this.full.has(id)) || !supabase) return hit ?? null;
    const { data } = await supabase.from('resources').select('*').eq('id', id).maybeSingle();
    if (!data) return null;
    const rec = normalizeResource(data as Partial<Resource>);
    this.records.set(rec.id, rec);
    this.full.add(rec.id);
    this.emit();
    return rec;
  }
}

export const placeLoader = new PlaceLoader();
if (typeof window !== 'undefined' && (window as unknown as { __LL_TEST__?: boolean }).__LL_TEST__ === true) (window as unknown as { __llLoader?: PlaceLoader }).__llLoader = placeLoader;

/** Places for the visible map area. `layers` decides whether optional-layer places are fetched. */
export function useMapPlaces(bounds: Bounds | null, showOptional: boolean) {
  const snap = useSyncExternalStore(placeLoader.subscribe, placeLoader.getSnapshot);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!bounds) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => placeLoader.request(bounds, showOptional ? ['main', 'optional'] : ['main']), DEBOUNCE_MS);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [bounds, showOptional]);
  return snap;
}

/** Places matching a small server-side query (an organisation's sites, a parent's facilities, places near a point,
 *  hidden places for moderators). Results are capped at `limit`; `more` says whether the cap was hit. */
export function usePlaceQuery(key: string | null, build: ((q: ReturnType<typeof placesBase>) => ReturnType<typeof placesBase>) | null, limit = 200) {
  const snap = useSyncExternalStore(queryCache.subscribe, queryCache.getSnapshot);
  useEffect(() => {
    if (!key || !build || !supabase || queryCache.has(key)) return;
    queryCache.start(key);
    void build(placesBase()).limit(limit + 1).then(({ data, error }) => {
      if (error) { queryCache.done(key, [], false, true); return; }
      const rows = (data ?? []).map((r) => normalizeResource(r as Partial<Resource>));
      rows.forEach((r) => placeLoader.records.has(r.id) || placeLoader.records.set(r.id, r));
      queryCache.done(key, rows.slice(0, limit), rows.length > limit, false);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return (key && snap.results.get(key)) || { rows: [] as Resource[], more: false, loading: Boolean(key && supabase), error: false };
}
function placesBase() {
  return supabase!.from('resources').select('*').in('category', PLACE_CATEGORIES as unknown as string[]);
}
const queryCache = (() => {
  const listeners = new Set<Listener>();
  let snapshot = { results: new Map<string, { rows: Resource[]; more: boolean; loading: boolean; error: boolean }>() };
  const set = (k: string, v: { rows: Resource[]; more: boolean; loading: boolean; error: boolean }) => {
    const results = new Map(snapshot.results); results.set(k, v); snapshot = { results }; listeners.forEach((l) => l());
  };
  return {
    subscribe: (l: Listener) => { listeners.add(l); return () => listeners.delete(l); },
    getSnapshot: () => snapshot,
    has: (k: string) => snapshot.results.has(k),
    start: (k: string) => set(k, { rows: [], more: false, loading: true, error: false }),
    done: (k: string, rows: Resource[], more: boolean, error: boolean) => set(k, { rows, more, loading: false, error }),
  };
})();
