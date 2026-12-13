import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Globe2 } from 'lucide-react';
import OpportunityFinder from '../components/OpportunityFinder';
import { usePublicResources } from '../lib/store';

/** Remote opportunities have no real-world location, so they live here instead of on the map. */
export default function Remote() {
  const { t } = useTranslation();
  const resources = usePublicResources();
  const remote = useMemo(() => resources.filter((r) => r.mode === 'remote'), [resources]);
  return (
    <OpportunityFinder
      list={remote}
      remotePage
      title={t('remote.title')}
      intro={
        <p className="lead">
          <Globe2 size={16} aria-hidden /> {t('remote.intro')}
        </p>
      }
    />
  );
}
