import type { TFunction } from 'i18next';

export interface FriendlyError {
  message: string;
  duplicateId?: string;
  duplicateOrgId?: string;
}

/** Turns database error codes raised by our triggers into plain-language messages. */
export function friendlyError(err: unknown, t: TFunction): FriendlyError {
  const raw = (err as { message?: string })?.message ?? String(err);
  const [code, arg] = raw.split(':').map((s) => s.trim());
  switch (code) {
    case 'AUTH_REQUIRED':
      return { message: t('errors.authRequired') };
    case 'SUSPENDED':
      return { message: t('errors.suspended', { date: arg }) };
    case 'RATE_LIMIT':
      return { message: arg === 'hour' ? t('errors.rateHour') : t('errors.rateDay') };
    case 'DUPLICATE':
      return { message: t('errors.duplicate'), duplicateId: arg };
    case 'DUPLICATE_ORG':
      return { message: t('errors.duplicateOrg'), duplicateOrgId: arg };
    case 'SPAM':
      return { message: t('errors.spam') };
    case 'PERSONAL_INFO':
      return { message: t('errors.personalInfo') };
    case 'TOO_SHORT':
      return { message: t('errors.tooShort', { field: t(`fieldNames.${arg}`, { defaultValue: arg }) }) };
    case 'TOO_LONG':
      return { message: t('errors.tooLong', { field: t(`fieldNames.${arg}`, { defaultValue: arg }) }) };
    case 'INVALID_URL':
      return { message: t('errors.invalidUrl') };
    case 'URL_REQUIRED':
      return { message: t('errors.urlRequired') };
    case 'INVALID_EMAIL':
      return { message: t('errors.invalidEmail') };
    case 'INVALID_PHONE':
      return { message: t('errors.invalidPhone') };
    case 'LOCATION_REQUIRED':
      return { message: t('errors.locationRequired') };
    case 'COUNTRY_REQUIRED':
      return { message: t('errors.countryRequired') };
    case 'EVIDENCE_REQUIRED':
      return { message: t('errors.evidenceRequired') };
    case 'ADMIN_ONLY':
      return { message: t('errors.adminOnly') };
    case 'BAD_SUBJECT':
      return { message: t('errors.badSubject') };
    case 'NOT_FOUND':
      return { message: t('errors.notFound') };
    case 'EVENT_DATE_REQUIRED':
      return { message: t('errors.eventDate') };
    case 'EVENT_IN_PAST':
      return { message: t('errors.eventPast') };
    case 'BAD_LANGUAGE':
      return { message: t('errors.badLanguage') };
  }
  if (/reviews_one_per_user|reports_one_per_user|duplicate key/.test(raw)) {
    return { message: /reports/.test(raw) ? t('errors.alreadyReported') : t('errors.alreadyReviewed') };
  }
  if (/Failed to fetch|NetworkError|network/i.test(raw)) return { message: t('errors.network') };
  return { message: t('errors.generic') };
}
