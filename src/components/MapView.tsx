import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import L from 'leaflet';
import { MarkerClusterGroup } from 'leaflet.markercluster';
import 'leaflet/dist/leaflet.css';
import 'leaflet.markercluster/dist/MarkerCluster.Default.css';
import { TILE_ATTRIBUTION, TILE_URL } from '../lib/geo';

export interface MapMarker {
  id: string;
  lat: number;
  lng: number;
  color: string;
  title: string;
  hollow?: boolean; // People Sent style
  hybrid?: boolean; // hybrid format: pin gets a ring
  kind?: string; // listing type: opportunity (round), service (rounded square), place (diamond), organization (square), event
}

export interface Bounds {
  south: number;
  west: number;
  north: number;
  east: number;
  centerLat: number;
  centerLng: number;
  zoom: number;
}

export interface MapHandle {
  flyTo: (lat: number, lng: number, zoom?: number) => void;
  fitBox: (south: number, north: number, west: number, east: number) => void;
  invalidate: () => void;
}

interface Props {
  markers: MapMarker[];
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  onBoundsChange?: (b: Bounds) => void;
  onMapClick?: (lat: number, lng: number) => void;
  initialCenter?: [number, number];
  initialZoom?: number;
  cluster?: boolean;
  className?: string;
  ariaLabel?: string;
  /** Extra attribution HTML (data sources and licence notices for what is shown). Must be trusted, static markup. */
  dataAttribution?: string;
  /** Areas with too many places to draw as pins: shown as a count bubble; clicking zooms into the area. */
  bubbles?: { key: string; lat: number; lng: number; count: number; south: number; north: number; west: number; east: number }[];
  bubbleLabel?: (count: number) => string;
}

function iconFor(m: MapMarker, selected: boolean) {
  const size = selected ? 26 : 18;
  return L.divIcon({
    className: 'll-pin-wrap',
    html: `<span class="ll-pin ll-pin--k-${m.kind ?? 'opportunity'}${m.hollow ? ' ll-pin--hollow' : ''}${m.hybrid ? ' ll-pin--hybrid' : ''}${selected ? ' ll-pin--selected' : ''}" style="--c:${m.color};width:${size}px;height:${size}px"></span>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

const MapView = forwardRef<MapHandle, Props>(function MapView(
  { markers, selectedId, onSelect, onBoundsChange, onMapClick, initialCenter = [20, 10], initialZoom = 2, cluster = true, className, ariaLabel, dataAttribution, bubbles, bubbleLabel },
  ref,
) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const bubbleLayer = useRef<L.LayerGroup | null>(null);
  const markerRefs = useRef(new Map<string, { marker: L.Marker; data: MapMarker }>());
  const handlers = useRef({ onSelect, onBoundsChange, onMapClick });
  handlers.current = { onSelect, onBoundsChange, onMapClick };

  useImperativeHandle(ref, () => ({
    flyTo: (lat, lng, zoom = 12) => map.current?.flyTo([lat, lng], zoom, { duration: 0.8 }),
    fitBox: (s, n, w, e) => map.current?.fitBounds([[s, w], [n, e]], { maxZoom: 15, padding: [20, 20] }),
    invalidate: () => map.current?.invalidateSize(),
  }));

  useEffect(() => {
    if (!el.current || map.current) return;
    const m = L.map(el.current, {
      center: initialCenter,
      zoom: initialZoom,
      minZoom: 2,
      maxZoom: 18,
      worldCopyJump: true,
      zoomControl: true,
    });
    L.tileLayer(TILE_URL, { attribution: TILE_ATTRIBUTION, maxZoom: 19 }).addTo(m);
    const group: L.LayerGroup = cluster
      ? (new MarkerClusterGroup({ showCoverageOnHover: false, maxClusterRadius: 45, spiderfyOnMaxZoom: true }) as unknown as L.LayerGroup)
      : L.layerGroup();
    group.addTo(m);
    layer.current = group;
    bubbleLayer.current = L.layerGroup().addTo(m);
    let alive = true;
    const emit = () => {
      if (!alive) return;
      const b = m.getBounds();
      const c = m.getCenter();
      handlers.current.onBoundsChange?.({
        south: b.getSouth(), west: b.getWest(), north: b.getNorth(), east: b.getEast(),
        centerLat: c.lat, centerLng: c.lng, zoom: m.getZoom(),
      });
    };
    m.on('moveend', emit);
    m.on('click', (e: L.LeafletMouseEvent) => handlers.current.onMapClick?.(e.latlng.lat, e.latlng.lng));
    map.current = m;
    // automated map tests set window.__LL_TEST__ before the page loads; nothing is exposed otherwise
    if ((window as unknown as { __LL_TEST__?: boolean }).__LL_TEST__ === true) (window as unknown as { __llMap?: L.Map }).__llMap = m;
    const first = setTimeout(() => {
      if (!alive) return;
      m.invalidateSize();
      emit();
    }, 0);
    const ro = new ResizeObserver(() => alive && m.invalidateSize());
    ro.observe(el.current);
    return () => {
      alive = false;
      clearTimeout(first);
      ro.disconnect();
      m.off();
      m.stop();
      m.remove();
      map.current = null;
      markerRefs.current.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync markers
  useEffect(() => {
    const group = layer.current;
    if (!group) return;
    const existing = markerRefs.current;
    const next = new Set(markers.map((m) => m.id));
    const toRemove: L.Marker[] = [];
    for (const [id, { marker }] of existing) {
      if (!next.has(id)) {
        toRemove.push(marker);
        existing.delete(id);
      }
    }
    const toAdd: L.Marker[] = [];
    for (const m of markers) {
      const prev = existing.get(m.id);
      if (prev && prev.data.lat === m.lat && prev.data.lng === m.lng && prev.data.color === m.color && prev.data.hollow === m.hollow && prev.data.hybrid === m.hybrid && prev.data.kind === m.kind) continue;
      if (prev) {
        toRemove.push(prev.marker);
      }
      const marker = L.marker([m.lat, m.lng], { icon: iconFor(m, m.id === selectedId), title: m.title, alt: m.title, keyboard: true, riseOnHover: true });
      marker.on('click', () => handlers.current.onSelect?.(m.id));
      existing.set(m.id, { marker, data: m });
      toAdd.push(marker);
    }
    const g = group as unknown as { removeLayers?: (l: L.Layer[]) => void; addLayers?: (l: L.Layer[]) => void };
    if (g.removeLayers && g.addLayers) {
      if (toRemove.length) g.removeLayers(toRemove);
      if (toAdd.length) g.addLayers(toAdd);
    } else {
      toRemove.forEach((x) => group.removeLayer(x));
      toAdd.forEach((x) => group.addLayer(x));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [markers]);

  // Count bubbles for dense areas (not clustered with pins)
  useEffect(() => {
    const g = bubbleLayer.current;
    if (!g) return;
    g.clearLayers();
    for (const b of bubbles ?? []) {
      const label = bubbleLabel ? bubbleLabel(b.count) : String(b.count);
      const text = b.count >= 10000 ? `${Math.round(b.count / 1000)}k` : b.count >= 1000 ? `${(b.count / 1000).toFixed(1)}k` : String(b.count);
      const mk = L.marker([b.lat, b.lng], {
        icon: L.divIcon({ className: 'll-dense-wrap', html: `<span class="ll-dense">${text}</span>`, iconSize: [44, 44], iconAnchor: [22, 22] }),
        title: label, alt: label, keyboard: true,
      });
      mk.on('click', () => map.current?.fitBounds([[b.south, b.west], [b.north, b.east]], { padding: [10, 10] }));
      g.addLayer(mk);
    }
  }, [bubbles, bubbleLabel]);

  // Data-source attribution (licence notices for the records on the map)
  const prevAttr = useRef<string | null>(null);
  useEffect(() => {
    const ctl = map.current?.attributionControl;
    if (!ctl) return;
    if (prevAttr.current) ctl.removeAttribution(prevAttr.current);
    if (dataAttribution) ctl.addAttribution(dataAttribution);
    prevAttr.current = dataAttribution ?? null;
  }, [dataAttribution]);

  // Highlight the selected marker
  const prevSelected = useRef<string | null>(null);
  useEffect(() => {
    const ids = [prevSelected.current, selectedId].filter(Boolean) as string[];
    for (const id of ids) {
      const ref = markerRefs.current.get(id);
      if (ref) ref.marker.setIcon(iconFor(ref.data, id === selectedId));
    }
    prevSelected.current = selectedId ?? null;
  }, [selectedId]);

  return <div ref={el} className={className ?? 'map'} role="region" aria-label={ariaLabel ?? 'Map'} />;
});

export default MapView;
