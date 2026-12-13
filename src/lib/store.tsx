import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase, isConfigured, redirectUrl } from './supabase';
import { PLACE_CATEGORIES, type CommunityNeed, type Organization, type Resource, type UpdateRun } from './types';
import offline from '../data/offline.json';

export type DataMode = 'loading' | 'live' | 'offline' | 'fallback';

interface Profile {
  id: string;
  display_name: string;
}

interface Store {
  mode: DataMode;
  resources: Resource[];
  organizations: Organization[];
  needs: CommunityNeed[];
  lastRun: UpdateRun | null;
  reload: () => Promise<void>;
  upsertResource: (r: Resource) => void;
  upsertOrganization: (o: Organization) => void;
  upsertNeed: (n: CommunityNeed) => void;
  removeNeed: (id: string) => void;
  session: Session | null;
  profile: Profile | null;
  isAdmin: boolean;
  suspendedUntil: string | null;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  setDisplayName: (name: string) => Promise<void>;
  displayNames: Record<string, string>;
  loadDisplayNames: (ids: (string | null | undefined)[]) => Promise<void>;
}

const Ctx = createContext<Store | null>(null);

const PAGE = 1000;
/** Reads a whole table page by page (no fixed cap, so nothing is silently cut off).
 *  For resources, place listings are left out: the map loads them by visible area (lib/mapData). */
async function fetchAll<T>(table: string, order = 'created_at'): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    let q = supabase!.from(table).select('*');
    if (table === 'resources') q = q.not('category', 'in', `(${PLACE_CATEGORIES.join(',')})`);
    const { data, error } = await q.order(order, { ascending: false }).order('id').range(from, from + PAGE - 1);
    if (error) throw error;
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < PAGE) break;
  }
  return out;
}

/** Fills in defaults so listings saved before the expanded fields existed still work everywhere. */
export function normalizeResource(r: Partial<Resource>): Resource {
  return {
    subcategory: null, subjects: [], grade_min: null, grade_max: null, education_text: null, eligibility_scope: 'unknown',
    eligible_countries: [], residency_requirements: null, academic_requirements: null, experience_requirements: null,
    international_applicants: 'unknown', travel_required: 'unknown', compensation: 'unknown', compensation_amount: null,
    compensation_currency: null, compensation_period: null, funding_available: 'unknown', application_fee: 'unknown',
    application_fee_amount: null, application_fee_currency: null, application_opens: null, program_start: null, program_end: null,
    duration_text: null, time_commitment: 'unknown', hours_per_week: null, application_url: null, additional_sources: [],
    verification_note: null, research_key: null,
    ...r,
    education_levels: r.education_levels ?? [],
  } as Resource;
}

const offlineResources = (offline.resources as unknown as Partial<Resource>[]).map(normalizeResource);
const offlineOrganizations = offline.organizations as unknown as Organization[];

export function AppProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<DataMode>(isConfigured ? 'loading' : 'offline');
  const [resources, setResources] = useState<Resource[]>(isConfigured ? [] : offlineResources);
  const [organizations, setOrganizations] = useState<Organization[]>(isConfigured ? [] : offlineOrganizations);
  const [needs, setNeeds] = useState<CommunityNeed[]>([]);
  const [lastRun, setLastRun] = useState<UpdateRun | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [suspendedUntil, setSuspendedUntil] = useState<string | null>(null);
  const [displayNames, setDisplayNames] = useState<Record<string, string>>({});

  const reload = useCallback(async () => {
    if (!supabase) return;
    try {
      const [res, orgs, nds] = await Promise.all([
        fetchAll<Resource>('resources').then((list) => list.map(normalizeResource)),
        fetchAll<Organization>('organizations'),
        fetchAll<CommunityNeed>('community_needs'),
      ]);
      setResources(res);
      setOrganizations(orgs);
      setNeeds(nds);
      setMode('live');
      const { data: runs } = await supabase.from('update_runs').select('*').is('summary->>kind', null).order('started_at', { ascending: false }).limit(1);
      setLastRun((runs?.[0] as UpdateRun) ?? null);
    } catch (e) {
      console.error('LocalLink: could not load data from Supabase', e);
      setResources(offlineResources);
      setOrganizations(offlineOrganizations);
      setNeeds([]);
      setMode('fallback');
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  // Authentication
  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    // Sign-in errors come back in the address bar (e.g. a redirect URL missing in Supabase settings).
    const params = new URLSearchParams(window.location.search);
    const authError = params.get('error_description') || params.get('error');
    if (authError) {
      window.history.replaceState(null, '', window.location.pathname + window.location.hash);
      setTimeout(() => alert(`Sign-in did not complete: ${authError}`), 100);
    }
    // Remove the one-time ?code=… from the address bar after sign-in
    if (params.has('code')) {
      const clean = window.location.pathname + window.location.hash;
      setTimeout(() => window.history.replaceState(null, '', clean), 1500);
    }
    return () => sub.subscription.unsubscribe();
  }, []);

  const uid = session?.user.id ?? null;
  useEffect(() => {
    if (!supabase || !uid) {
      setProfile(null);
      setIsAdmin(false);
      setSuspendedUntil(null);
      return;
    }
    let cancelled = false;
    (async () => {
      // The profile row is created by a database trigger at sign-up; retry briefly in case it is not there yet.
      for (let i = 0; i < 4 && !cancelled; i++) {
        const { data } = await supabase.from('profiles').select('id, display_name').eq('id', uid).maybeSingle();
        if (data) {
          setProfile(data as Profile);
          break;
        }
        await new Promise((r) => setTimeout(r, 700));
      }
      const { data: st } = await supabase.rpc('my_status');
      if (!cancelled && st) {
        setIsAdmin(Boolean(st.is_admin));
        setSuspendedUntil(st.suspended_until ?? null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [uid]);

  const signIn = useCallback(async () => {
    if (!supabase) return;
    sessionStorage.setItem('locallink:returnTo', window.location.hash || '#/');
    const { error } = await supabase.auth.signInWithOAuth({ provider: 'github', options: { redirectTo: redirectUrl() } });
    if (error) alert(error.message);
  }, []);

  // After returning from GitHub, go back to the page the visitor was on.
  useEffect(() => {
    if (!session) return;
    const back = sessionStorage.getItem('locallink:returnTo');
    if (back) {
      sessionStorage.removeItem('locallink:returnTo');
      if (back !== window.location.hash) window.location.hash = back;
    }
  }, [session]);

  const signOut = useCallback(async () => {
    await supabase?.auth.signOut();
  }, []);

  const setDisplayName = useCallback(
    async (name: string) => {
      if (!supabase || !uid) return;
      const { data, error } = await supabase.from('profiles').update({ display_name: name }).eq('id', uid).select('id, display_name').single();
      if (error) throw error;
      setProfile(data as Profile);
      setDisplayNames((m) => ({ ...m, [uid]: (data as Profile).display_name }));
    },
    [uid],
  );

  const loadDisplayNames = useCallback(
    async (ids: (string | null | undefined)[]) => {
      if (!supabase) return;
      const missing = [...new Set(ids.filter((x): x is string => Boolean(x) && !(x! in displayNames)))];
      if (!missing.length) return;
      const { data } = await supabase.from('profiles').select('id, display_name').in('id', missing);
      if (data) setDisplayNames((m) => ({ ...m, ...Object.fromEntries((data as Profile[]).map((p) => [p.id, p.display_name])) }));
    },
    [displayNames],
  );

  const upsertResource = useCallback((r: Resource) => setResources((list) => [normalizeResource(r), ...list.filter((x) => x.id !== r.id)]), []);
  const upsertOrganization = useCallback((o: Organization) => setOrganizations((list) => [o, ...list.filter((x) => x.id !== o.id)]), []);
  const upsertNeed = useCallback((n: CommunityNeed) => setNeeds((list) => [n, ...list.filter((x) => x.id !== n.id)]), []);
  const removeNeed = useCallback((id: string) => setNeeds((list) => list.filter((x) => x.id !== id)), []);

  const value = useMemo<Store>(
    () => ({
      mode, resources, organizations, needs, lastRun, reload, upsertResource, upsertOrganization, upsertNeed, removeNeed,
      session, profile, isAdmin, suspendedUntil, signIn, signOut, setDisplayName, displayNames, loadDisplayNames,
    }),
    [mode, resources, organizations, needs, lastRun, reload, upsertResource, upsertOrganization, upsertNeed, removeNeed,
      session, profile, isAdmin, suspendedUntil, signIn, signOut, setDisplayName, displayNames, loadDisplayNames],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore outside AppProvider');
  return s;
}

/** Visible listings: hidden ones are only returned by the database to their owner/admins; keep them out of public lists. */
export function usePublicResources(): Resource[] {
  const { resources } = useStore();
  return useMemo(() => resources.filter((r) => !r.hidden), [resources]);
}
