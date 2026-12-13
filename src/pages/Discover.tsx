import { useTranslation } from 'react-i18next';
import { Globe2, Map as MapIcon } from 'lucide-react';
import OpportunityFinder from '../components/OpportunityFinder';
import { usePublicResources } from '../lib/store';

export default function Discover() {
  const { t } = useTranslation();
  const resources = usePublicResources();
  return (
    <OpportunityFinder
      list={resources}
      title={t('nav.discover')}
      intro={
        <p className="view-links">
          <a className="map-link" href="#/"><MapIcon size={15} aria-hidden /> {t('map.viewMapInPerson')}</a>
          <a className="map-link" href="#/remote"><Globe2 size={15} aria-hidden /> {t('map.viewRemote')}</a>
          <span className="hint">{t('map.placesOnMap')}</span>
        </p>
      }
    />
  );
}
