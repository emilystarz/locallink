import { useTranslation } from 'react-i18next';
import OpportunityFinder from '../components/OpportunityFinder';
import { usePublicResources } from '../lib/store';

export default function Discover() {
  const { t } = useTranslation();
  const resources = usePublicResources();
  return <OpportunityFinder list={resources} title={t('nav.discover')} />;
}
