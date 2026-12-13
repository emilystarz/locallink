import registry from '../../research/sources/registry.json';

export interface DataSource {
  key: string;
  name: string;
  url: string;
  owner: string;
  license: string;
  terms_url: string;
  allowed_use: string;
  attribution: string;
  restrictions: string;
  reviewed: string;
  approval: 'approved' | 'approved_with_conditions' | 'discovery_only' | 'not_usable' | 'pending_review' | 'blocked_licence_review';
  notes: string;
}

export const SOURCES = registry.sources as DataSource[];
export const sourceByKey = (key: string) => SOURCES.find((s) => s.key === key) ?? null;
/** Static file with every Paris-derived record, published under ODbL 1.0 (see research/sources/ODBL-PARIS.md). */
export const ODBL_EXTRACT_PATH = 'data/paris-odbl-extract.json';
