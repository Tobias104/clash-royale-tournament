import { useEffect, useMemo, useState } from 'react';
import Admin from './Admin';
import Ambient from './Ambient';
import BracketView from './BracketView';
import { Celebration, ChampionBar } from './Celebration';
import Countdown from './Countdown';
import { browserZone, COUNTRIES } from './countries';
import HistoryPage from './HistoryPage';
import { useAdmin, useData, useHash, useHistory, useProfile } from './hooks';
import { buildBracket, isReal, resolve, standings, withBestOf } from './lib';
import type { Result, Size, Slot } from './lib';
import MatchModal from './MatchModal';
import Nav, { pageOf } from './Nav';
import ProfilePage from './ProfilePage';
import { TzContext } from './prefs';
import RulesPage from './RulesPage';
import { ToastProvider } from './ui';
import type { Participant } from './types';

export default function App() {
  const { t, participants, results, games, schedule, err, reload } = useData();
  const auth = useAdmin();
  const { profile, save } = useProfile(auth.userId);
  const page = pageOf(useHash());
  const history = useHistory(page === 'historial' || page === 'perfil', t?.finished_at ?? t?.id ?? null);
  const [open, setOpen] = useState<string | null>(null);
  const tz = profile?.timezone ?? browserZone();
  const [celebrate, setCelebrate] = useState(false);

  const size: Size = t?.size === 16 ? 16 : 8;
  const parts = useMemo(() => new Map<string, Participant>(participants.map((p) => [p.id, p] as [string, Participant])), [participants]);
  const names = useMemo(() => new Map<string, string>(participants.map((p) => [p.id, p.display_name] as [string, string])), [participants]);
  const defs = useMemo(() => withBestOf(buildBracket(size), t?.bo_overrides ?? {}), [size, t?.bo_overrides]);
  const slots = useMemo(() => {
    const s: Slot[] = Array.from({ length: size }, () => null);
    for (const p of participants) if (p.slot < size) s[p.slot] = p.id;
    return s;
  }, [participants, size]);
  const state = useMemo(() => {
    const byMatch = Object.fromEntries(results.map((r) => [r.match_id, r])) as Record<string, Result>;
    return resolve(defs, slots, byMatch);
  }, [defs, slots, results]);

  const champId = t?.status === 'finished' ? standings(state).champion : null;
  const champ = isReal(champId) ? parts.get(champId) : undefined;
  const champInfo = champ && t ? {
    name: champ.display_name, clan: champ.clan_name, logo: champ.clan_logo_url, tournament: t.name,
    countryCode: champ.country, country: COUNTRIES.find((c) => c.code === champ.country)?.name ?? null,
  } : null;
  // La celebración se abre sola la primera vez que se ve un torneo terminado; la barra del campeón queda hasta que empiece otro torneo.
  useEffect(() => {
    if (!t || !champInfo) { setCelebrate(false); return; }
    try {
      const key = `celebrated:${t.id}`;
      if (!window.localStorage.getItem(key)) { window.localStorage.setItem(key, '1'); setCelebrate(true); }
    } catch { setCelebrate(true); }
  }, [t?.id, champInfo?.name]);

  const title = t?.name ?? 'Torneo Clash Royale';
  const status = !t ? 'Sin torneo' : t.status === 'draft' ? 'Por comenzar' : t.status === 'live' ? 'En curso' : 'Finalizado';

  return (
    <ToastProvider>
    <TzContext.Provider value={tz}>
      <Ambient />
      <div className="app">
        <Nav title={title} status={status} page={page} isStaff={auth.isStaff} />
        {err && <p className="note">No se pudo cargar el torneo: {err}</p>}
        {page === 'actual' && (
          <>
            {champInfo && <ChampionBar info={champInfo} onOpen={() => setCelebrate(true)} />}
            <BracketView size={size} state={state} slots={slots} names={names} hasPlayers={participants.length > 0} active={open} onOpen={setOpen} />
            <Countdown t={t} state={state} participants={participants} schedule={schedule} tag={profile?.player_tag ?? null} />
          </>
        )}
        {page === 'reglas' && <div className="scroll"><RulesPage /></div>}
        {page === 'historial' && <div className="scroll"><HistoryPage data={history.data} err={history.err} /></div>}
        {page === 'perfil' && <div className="scroll"><ProfilePage email={auth.email} profile={profile} save={save} history={history.data} /></div>}
        {page === 'admin' && <div className="scroll"><Admin auth={auth} t={t} participants={participants} schedule={schedule} defs={defs} reload={reload} /></div>}
        {celebrate && champInfo && page === 'actual' && <Celebration info={champInfo} onClose={() => setCelebrate(false)} />}
        {open && page === 'actual' && t && state[open] && (
          <MatchModal
            key={open} m={state[open]} tournament={t} parts={parts} names={names} defs={defs} games={games}
            scheduledAt={schedule.find((s) => s.match_id === open)?.scheduled_at ?? null}
            canMark={auth.canOrganize} canAdmin={auth.canAdmin} onClose={() => setOpen(null)} reload={reload}
          />
        )}
      </div>
    </TzContext.Provider>
    </ToastProvider>
  );
}
