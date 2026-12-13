import { useTranslation } from 'react-i18next';
import { BadgeCheck, CircleHelp, Sparkles, TriangleAlert, Users } from 'lucide-react';
import type { Category, SourceType, VerificationStatus } from '../lib/types';
import { CategoryIcon } from '../lib/categories';

export function SourceBadge({ source }: { source: SourceType }) {
  const { t } = useTranslation();
  return (
    <span className={`badge badge--${source}`} title={t(`source.${source}_help`)}>
      {source === 'ai_found' ? <Sparkles size={12} aria-hidden /> : <Users size={12} aria-hidden />}
      {t(`source.${source}`)}
    </span>
  );
}

export function StatusBadge({ status }: { status: VerificationStatus }) {
  const { t } = useTranslation();
  const Icon = status === 'verified' ? BadgeCheck : status === 'needs_review' ? TriangleAlert : status === 'people_sent' ? Users : CircleHelp;
  return (
    <span className={`badge badge--status-${status}`} title={t(`status.${status}_help`)}>
      <Icon size={12} aria-hidden />
      {t(`status.${status}`)}
    </span>
  );
}

/** Shows the source label, plus the verification status when it adds information. */
export function Labels({ source, status }: { source: SourceType; status: VerificationStatus }) {
  return (
    <span className="labels">
      <SourceBadge source={source} />
      {!(source === 'people_sent' && status === 'people_sent') && <StatusBadge status={status} />}
    </span>
  );
}

export function CategoryTag({ category }: { category: Category }) {
  const { t } = useTranslation();
  return (
    <span className="cat-tag">
      <CategoryIcon category={category} size={14} />
      {t(`category.${category}`)}
    </span>
  );
}
