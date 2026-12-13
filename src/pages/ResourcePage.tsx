import { useLocation, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useStore } from '../lib/store';
import ResourceDetail from '../components/ResourceDetail';
import MapView from '../components/MapView';
import { CATEGORY_META } from '../lib/categories';
import { Notice } from '../components/ui';

export default function ResourcePage() {
  const { id } = useParams();
  const { t } = useTranslation();
  const { resources, mode } = useStore();
  const location = useLocation();
  const published = (location.state as { published?: string } | null)?.published;
  const r = resources.find((x) => x.id === id);
  if (!r) return <div className="page page--narrow"><p className="muted">{mode === 'loading' ? t('common.loading') : t('detail.notFound')}</p></div>;
  return (
    <div className="page page--detail">
      {published && <Notice kind="success">{published === 'updated' ? t('contribute.updated') : t('contribute.published')}</Notice>}
      <div className="detail-layout">
        <ResourceDetail resource={r} onBack={() => window.history.length > 1 ? window.history.back() : (window.location.hash = '#/discover')} />
        {r.lat != null && r.lng != null && (
          <aside className="detail-map">
            <MapView key={r.id} markers={[{ id: r.id, lat: r.lat, lng: r.lng, color: CATEGORY_META[r.category].color, title: r.title, hollow: r.source_type === 'people_sent' }]} cluster={false} initialCenter={[r.lat, r.lng]} initialZoom={r.location_precision === 'country' ? 4 : 12} className="map map--small" ariaLabel={r.title} />
            <a className="link-btn" href={`#/?r=${r.id}`}>{t('common.viewOnMap')}</a>
          </aside>
        )}
      </div>
    </div>
  );
}
