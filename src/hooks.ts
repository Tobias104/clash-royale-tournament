import { useCallback, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { sb } from './supabase';
import type { GameRow, Participant, Role, ScheduleRow, Tournament } from './types';
import type { Result } from './lib';

export type ResultRow = Result & { decided_at: string; source: string };

/** Carga el torneo más reciente (en curso, borrador o el último finalizado) y se actualiza en tiempo real. */
export function useData() {
  const [t, setT] = useState<Tournament | null>(null);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [results, setResults] = useState<ResultRow[]>([]);
  const [games, setGames] = useState<GameRow[]>([]);
  const [schedule, setSchedule] = useState<ScheduleRow[]>([]);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    const a = await sb.from('tournaments').select('*').order('created_at', { ascending: false }).limit(1);
    if (a.error) { setErr(a.error.message); return; }
    const cur = ((a.data ?? [])[0] ?? null) as Tournament | null;
    if (!cur) { setT(null); setParticipants([]); setResults([]); setGames([]); setSchedule([]); setErr(''); return; }
    const [b, c, d, e] = await Promise.all([
      sb.from('participants').select('*').eq('tournament_id', cur.id),
      sb.from('match_results').select('*').eq('tournament_id', cur.id),
      sb.from('games').select('*').eq('tournament_id', cur.id),
      sb.from('match_schedule').select('*').eq('tournament_id', cur.id),
    ]);
    if (b.error || c.error || d.error || e.error) { setErr((b.error ?? c.error ?? d.error ?? e.error)!.message); return; }
    setT(cur);
    setParticipants(b.data as Participant[]);
    setResults(c.data as ResultRow[]);
    setGames(d.data as GameRow[]);
    setSchedule(e.data as ScheduleRow[]);
    setErr('');
  }, []);

  useEffect(() => {
    void load();
    const ch = sb
      .channel('torneo')
      .on('postgres_changes', { event: '*', schema: 'public' }, () => void load())
      .subscribe();
    return () => { void sb.removeChannel(ch); };
  }, [load]);

  return { t, participants, results, games, schedule, err, reload: load };
}

export interface AdminState {
  ready: boolean;
  userId: string | null;
  email: string | null;
  role: Role | null;
  isStaff: boolean;
  canOrganize: boolean; // crear torneos y cargar participantes
  canAdmin: boolean; // cargar y corregir resultados
  isOwner: boolean;
}

export function useAdmin(): AdminState {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [role, setRole] = useState<Role | null>(null);

  useEffect(() => {
    void sb.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); });
    const { data } = sb.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const email = session?.user.email?.toLowerCase() ?? null;
  useEffect(() => {
    if (!email) { setRole(null); return; }
    void sb.from('staff').select('role').eq('email', email).maybeSingle().then(({ data }) => setRole((data?.role as Role | undefined) ?? null));
  }, [email]);

  return {
    ready, userId: session?.user.id ?? null, email, role,
    isStaff: role !== null,
    canOrganize: role === 'owner' || role === 'admin' || role === 'organizer',
    canAdmin: role === 'owner' || role === 'admin',
    isOwner: role === 'owner',
  };
}

export function useHash(): string {
  const [h, setH] = useState(window.location.hash);
  useEffect(() => {
    const f = () => setH(window.location.hash);
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, []);
  return h;
}

/** Hora actual que se actualiza cada segundo mientras `active` sea verdadero (para las cuentas regresivas). */
export function useNow(active: boolean): number {
  const [n, setN] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setN(Date.now()), 1000);
    return () => clearInterval(id);
  }, [active]);
  return n;
}

export interface Profile { country: string | null; timezone: string | null; player_tag: string | null }

/** Perfil propio (país, zona horaria, Player Tag). Cada persona solo ve y edita el suyo. */
export function useProfile(userId: string | null) {
  const [profile, setProfile] = useState<Profile | null>(null);
  useEffect(() => {
    if (!userId) { setProfile(null); return; }
    void sb.from('profiles').select('country,timezone,player_tag').eq('user_id', userId).maybeSingle()
      .then(({ data }) => setProfile((data as Profile | null) ?? { country: null, timezone: null, player_tag: null }));
  }, [userId]);
  const save = useCallback(async (p: Profile): Promise<string> => {
    if (!userId) return 'Ingresá primero.';
    const { error } = await sb.from('profiles').upsert({ user_id: userId, ...p, updated_at: new Date().toISOString() });
    if (error) return error.message;
    setProfile(p);
    return '';
  }, [userId]);
  return { profile, save };
}

export interface HistoryData {
  tournaments: Tournament[];
  participants: Participant[];
  results: (ResultRow & { tournament_id: string })[];
  games: GameRow[];
}

/** Todos los torneos finalizados con sus participantes, resultados y partidas (solo se carga cuando hace falta). */
export function useHistory(enabled: boolean, version: string | null) {
  const [data, setData] = useState<HistoryData | null>(null);
  const [loadedFor, setLoadedFor] = useState<string | null | undefined>(undefined);
  const [err, setErr] = useState('');
  const load = useCallback(async () => {
    const a = await sb.from('tournaments').select('*').eq('status', 'finished').order('finished_at', { ascending: false });
    if (a.error) { setErr(a.error.message); return; }
    const tournaments = (a.data ?? []) as Tournament[];
    const ids = tournaments.map((t) => t.id);
    if (!ids.length) { setData({ tournaments, participants: [], results: [], games: [] }); return; }
    const [b, c, d] = await Promise.all([
      sb.from('participants').select('*').in('tournament_id', ids),
      sb.from('match_results').select('*').in('tournament_id', ids),
      sb.from('games').select('*').in('tournament_id', ids),
    ]);
    if (b.error || c.error || d.error) { setErr((b.error ?? c.error ?? d.error)!.message); return; }
    setErr('');
    setData({ tournaments, participants: b.data as Participant[], results: c.data as HistoryData['results'], games: d.data as GameRow[] });
  }, []);
  useEffect(() => {
    if (!enabled || loadedFor === version) return;
    setLoadedFor(version);
    void load();
  }, [enabled, version, loadedFor, load]);
  return { data, err };
}
