import { fmtDate } from './countries';
import { useNow } from './hooks';
import { isReal } from './lib';
import type { Resolved } from './lib';
import { useTz } from './prefs';
import type { Participant, ScheduleRow, Tournament } from './types';

const dhms = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d > 0 ? `${d}d ` : ''}${p(Math.floor((s % 86400) / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
};

interface Props { t: Tournament | null; state: Record<string, Resolved>; participants: Participant[]; schedule: ScheduleRow[]; tag: string | null }

/** Cuenta regresiva hasta el inicio del torneo y hasta el próximo enfrentamiento de la persona (según su Player Tag). */
export default function Countdown({ t, state, participants, schedule, tag }: Props) {
  const now = useNow(true);
  const tz = useTz();
  if (!t || t.status === 'finished') return null;
  const lines: string[] = [];
  if (t.planned_start && Date.parse(t.planned_start) > now) {
    lines.push(`El torneo comienza en ${dhms(Date.parse(t.planned_start) - now)} · ${fmtDate(t.planned_start, tz, true)}`);
  }
  const me = tag ? participants.find((p) => p.player_tag === tag) : undefined;
  if (me) {
    const mine = Object.values(state)
      .filter((m) => !m.result && !m.auto && !m.skipped && isReal(m.a) && isReal(m.b) && (m.a === me.id || m.b === me.id))
      .map((m) => ({ m, at: schedule.find((s) => s.match_id === m.def.id)?.scheduled_at ?? null }))
      .filter((x) => x.at)
      .sort((x, y) => Date.parse(x.at as string) - Date.parse(y.at as string))[0];
    if (mine) {
      const rival = participants.find((p) => p.id === (mine.m.a === me.id ? mine.m.b : mine.m.a));
      const left = Date.parse(mine.at as string) - now;
      lines.push(`Tu próximo enfrentamiento: ${mine.m.def.label} contra ${rival?.display_name ?? 'un rival por definir'} · ${left > 0 ? `en ${dhms(left)}` : 'ya podés jugarlo'} (${fmtDate(mine.at, tz)})`);
    }
  }
  if (!lines.length) return null;
  return <div className="cd" role="status">{lines.map((l) => <p key={l}>{l}</p>)}<small>Horarios en {tz}</small></div>;
}
