import { useEffect, useMemo, useState } from 'react';
import { COUNTRIES, browserZone, flagOf } from './countries';
import type { HistoryData, Profile } from './hooks';
import Login from './Login';
import { sb } from './supabase';
import { aggregate } from './stats';
import type { TItem } from './stats';

const TAG = /^#?[0-9A-Za-z]{3,15}$/;

interface Props {
  email: string | null;
  profile: Profile | null;
  save: (p: Profile) => Promise<string>;
  history: HistoryData | null;
}

export default function ProfilePage({ email, profile, save, history }: Props) {
  const [country, setCountry] = useState('');
  const [zone, setZone] = useState('');
  const [tag, setTag] = useState('');
  const [msg, setMsg] = useState('');
  const detected = browserZone();

  useEffect(() => {
    if (!profile) return;
    setCountry(profile.country ?? '');
    setZone(profile.timezone ?? detected);
    setTag(profile.player_tag ?? '');
  }, [profile, detected]);

  const zones = useMemo(() => {
    const c = COUNTRIES.find((x) => x.code === country);
    return [...new Set([detected, ...(c ? c.zones : COUNTRIES.flatMap((x) => x.zones))])];
  }, [country, detected]);

  const mine = useMemo(() => {
    const t = tag.trim() ? '#' + tag.trim().toUpperCase().replace(/^#/, '') : '';
    if (!t || !history) return null;
    const items: TItem[] = history.tournaments.map((tt) => ({
      t: tt, participants: history.participants.filter((p) => p.tournament_id === tt.id), results: history.results.filter((r) => r.tournament_id === tt.id),
    }));
    return aggregate(items).find((p) => p.tag === t) ?? null;
  }, [tag, history]);

  if (!email) return <div className="page"><p className="mut">Para ver y editar tu perfil, ingresá o creá tu cuenta. Crear una cuenta no te inscribe en ningún torneo: eso lo hace la organización.</p><Login /></div>;

  async function submit() {
    if (tag.trim() && !TAG.test(tag.trim())) return setMsg('El Player Tag no es válido.');
    const r = await save({ country: country || null, timezone: zone || null, player_tag: tag.trim() ? '#' + tag.trim().toUpperCase().replace(/^#/, '') : null });
    setMsg(r || 'Perfil guardado.');
  }

  return (
    <div className="page">
      <div className="row between"><h2>Mi perfil</h2><button className="ghost" onClick={() => void sb.auth.signOut()}>Salir ({email})</button></div>
      <section className="card">
        <label>País
          <select value={country} onChange={(e) => { setCountry(e.target.value); const c = COUNTRIES.find((x) => x.code === e.target.value); if (c && !c.zones.includes(zone)) setZone(c.zones[0]); }}>
            <option value="">— Elegir —</option>
            {COUNTRIES.map((c) => <option key={c.code} value={c.code}>{flagOf(c.code)} {c.name}</option>)}
          </select>
        </label>
        <label>Zona horaria
          <select value={zone} onChange={(e) => setZone(e.target.value)}>
            {zones.map((z) => <option key={z} value={z}>{z}{z === detected ? ' (detectada en tu navegador)' : ''}</option>)}
          </select>
        </label>
        <p className="mut">Todos los horarios del sitio se muestran en esta zona. Cambiarla no altera los horarios reales del torneo, que se guardan en UTC.</p>
        <label>Mi Player Tag de Clash Royale (opcional)
          <input value={tag} placeholder="#TAG" onChange={(e) => setTag(e.target.value)} />
        </label>
        <button onClick={() => void submit()}>Guardar</button>
        {msg && <p className="mut">{msg}</p>}
      </section>
      <section className="card">
        <h3>Mis estadísticas</h3>
        {!tag.trim() && <p className="mut">Cargá tu Player Tag para ver tus estadísticas y la cuenta regresiva de tus enfrentamientos.</p>}
        {tag.trim() && !history && <p className="mut">Cargando…</p>}
        {tag.trim() && history && !mine && <p className="mut">Todavía no jugaste ningún torneo finalizado con ese Player Tag.</p>}
        {mine && (
          <dl className="kv">
            <dt>Participaciones</dt><dd>{mine.participations}</dd>
            <dt>Campeonatos</dt><dd>{mine.titles}</dd>
            <dt>Subcampeonatos</dt><dd>{mine.runnerUps}</dd>
            <dt>Series ganadas</dt><dd>{mine.wins}</dd>
            <dt>Series perdidas</dt><dd>{mine.losses}</dd>
          </dl>
        )}
      </section>
    </div>
  );
}
