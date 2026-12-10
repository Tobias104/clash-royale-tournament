import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { sb } from './supabase';
import Login from './Login';
import type { AdminState } from './hooks';
import { groupTandas } from './lib';
import type { MatchDef } from './lib';
import { fmtDate } from './countries';
import { demoRows } from './demo';
import { useTz } from './prefs';
import { Btn, CountrySelect, Req, useToast } from './ui';
import type { Participant, Role, ScheduleRow, Tournament } from './types';

const TAG = /^#?[0-9A-Za-z]{3,15}$/;
const norm = (t: string) => '#' + t.trim().toUpperCase().replace(/^#/, '');
interface Row { name: string; tag: string; clan: string; clanTag: string; country: string; logo: string; logoBg: string }
const blankRow = (): Row => ({ name: '', tag: '', clan: '', clanTag: '', country: '', logo: '', logoBg: '' });
const isBlank = (r: Row) => !r.name.trim() && !r.tag.trim() && !r.clan.trim() && !r.clanTag.trim() && !r.country && !r.logo;
const rowOf = (p?: Participant): Row =>
  p ? { name: p.display_name, tag: p.player_tag, clan: p.clan_name ?? '', clanTag: p.clan_tag ?? '', country: p.country ?? '', logo: p.clan_logo_url ?? '', logoBg: p.clan_logo_bg ?? '' } : blankRow();
const problemOf = (r: Row): string | null =>
  isBlank(r) ? null : !r.name.trim() ? 'falta el nombre visible' : !TAG.test(r.tag.trim()) ? 'falta un Player Tag válido' : r.clanTag.trim() && !TAG.test(r.clanTag.trim()) ? 'el código del clan no es válido' : null;

const ROLES: { v: Role; t: string }[] = [
  { v: 'admin', t: 'Administrador (colaborador)' },
  { v: 'organizer', t: 'Organizador' },
  { v: 'moderator', t: 'Moderador' },
];
const roleName = (r: string) => (r === 'owner' ? 'Dueño' : ROLES.find((x) => x.v === r)?.t ?? r);

const toLocalInput = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

/** Mide el logo y toma el color de sus bordes, para rellenar los costados cuando no es cuadrado. */
async function analyzeImage(file: File): Promise<{ w: number; h: number; bg: string }> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = 32;
    c.height = 32;
    const ctx = c.getContext('2d');
    if (!ctx) return { w: img.naturalWidth, h: img.naturalHeight, bg: '#0b1445' };
    ctx.drawImage(img, 0, 0, 32, 32);
    const d = ctx.getImageData(0, 0, 32, 32).data;
    let r = 0, g = 0, b = 0, n = 0;
    const take = (x: number, y: number) => { const i = (y * 32 + x) * 4; if (d[i + 3] > 200) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; } };
    for (let k = 0; k < 32; k++) { take(k, 0); take(k, 31); take(0, k); take(31, k); }
    const hex = (v: number) => Math.round(v).toString(16).padStart(2, '0');
    return { w: img.naturalWidth, h: img.naturalHeight, bg: n ? `#${hex(r / n)}${hex(g / n)}${hex(b / n)}` : '#0b1445' };
  } finally {
    URL.revokeObjectURL(url);
  }
}

interface Props {
  auth: AdminState;
  t: Tournament | null;
  participants: Participant[];
  schedule: ScheduleRow[];
  defs: MatchDef[];
  reload: () => Promise<void>;
}

export default function Admin({ auth, t, participants, schedule, defs, reload }: Props) {
  const tz = useTz();
  const toast = useToast();
  const size = t?.size ?? 8;
  const [rows, setRows] = useState<Row[]>(() => Array.from({ length: size }, blankRow));
  const hydrated = useRef<string | null>(null);
  const [status, setStatus] = useState<{ kind: 'ok' | 'warn' | 'err'; text: string } | null>(null);
  const [newName, setNewName] = useState('Torneo Clash Royale');
  const [newSize, setNewSize] = useState<8 | 16>(8);
  const [staff, setStaff] = useState<{ email: string; role: string }[]>([]);
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState<Role>('admin');
  const [log, setLog] = useState<{ id: number; at: string; actor: string; action: string; table_name: string; row_key: string | null }[]>([]);
  const [start, setStart] = useState('');
  const [est3, setEst3] = useState(30);
  const [est5, setEst5] = useState(50);

  const active = t && t.status !== 'finished' ? t : null;
  const draft = active?.status === 'draft';
  const live = active?.status === 'live';
  const draftKey = active ? `draft:${active.id}` : '';

  useEffect(() => {
    setStart(toLocalInput(t?.planned_start ?? null));
    setEst3(t?.est_bo3_min ?? 30);
    setEst5(t?.est_bo5_min ?? 50);
  }, [t?.planned_start, t?.id, t?.est_bo3_min, t?.est_bo5_min]);

  // Carga los jugadores del torneo y recupera lo que quedó escrito en este navegador: nada se borra solo
  useEffect(() => {
    if (!active || hydrated.current === active.id) return;
    let local: Row[] | null = null;
    try { const raw = window.localStorage.getItem(draftKey); if (raw) local = JSON.parse(raw) as Row[]; } catch { local = null; }
    setRows(Array.from({ length: active.size }, (_, i) => {
      const l = local?.[i];
      return l && !isBlank({ ...blankRow(), ...l }) ? { ...blankRow(), ...l } : rowOf(participants.find((p) => p.slot === i));
    }));
    hydrated.current = active.id;
  }, [active?.id, participants, active?.size, draftKey]);

  // Guardado automático (a la base de datos si el jugador está completo; siempre en este navegador)
  useEffect(() => {
    if (!active || hydrated.current !== active.id || !auth.canOrganize) return;
    try { window.localStorage.setItem(draftKey, JSON.stringify(rows)); } catch { /* sin almacenamiento local */ }
    const id = window.setTimeout(() => void autosave(), 1200);
    return () => window.clearTimeout(id);
  }, [rows]);

  async function loadStaff() {
    const { data } = await sb.from('staff').select('email,role').order('email');
    setStaff((data ?? []) as { email: string; role: string }[]);
  }
  async function loadLog() {
    const { data } = await sb.from('audit_log').select('id,at,actor,action,table_name,row_key').order('id', { ascending: false }).limit(40);
    setLog((data ?? []) as typeof log);
  }
  useEffect(() => {
    if (auth.isStaff) { void loadStaff(); void loadLog(); }
  }, [auth.isStaff]);

  if (!auth.ready) return <p className="page mut">Cargando…</p>;
  if (!auth.email) return <div className="page"><Login /></div>;
  if (!auth.isStaff) {
    return (
      <div className="page card">
        <h2>Sin permisos</h2>
        <p>La cuenta {auth.email} no integra el personal del torneo. Pedile al dueño que te agregue con ese correo.</p>
        <Btn onClick={() => sb.auth.signOut()}>Salir</Btn>
      </div>
    );
  }

  const fail = (m: string) => { toast(m, 'error'); return false; };
  const setRow = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  async function autosave(): Promise<boolean> {
    if (!active || !auth.canOrganize || (!draft && !live)) return true;
    const problems: string[] = [];
    const seen = new Set<string>();
    const deletes: number[] = [];
    const upserts: Record<string, unknown>[] = [];
    rows.forEach((r, i) => {
      const existing = participants.find((p) => p.slot === i);
      if (isBlank(r)) { if (existing && draft) deletes.push(i); return; }
      const pr = problemOf(r);
      if (pr) { problems.push(`Jugador ${i + 1}: ${pr}`); return; }
      const tag = norm(r.tag);
      if (seen.has(tag)) { problems.push(`Jugador ${i + 1}: el Player Tag está repetido`); return; }
      seen.add(tag);
      const payload = {
        tournament_id: active.id, slot: i, display_name: r.name.trim(), player_tag: tag, clan_name: r.clan.trim() || null,
        clan_tag: r.clanTag.trim() ? norm(r.clanTag) : null, country: r.country || null, clan_logo_url: r.logo || null, clan_logo_bg: r.logo ? r.logoBg || null : null,
      };
      if (live && !existing) return; // con el torneo iniciado no se agregan jugadores
      const same = existing && existing.display_name === payload.display_name && existing.player_tag === payload.player_tag && (existing.clan_name ?? null) === payload.clan_name
        && (existing.clan_tag ?? null) === payload.clan_tag && (existing.country ?? null) === payload.country && (existing.clan_logo_url ?? null) === payload.clan_logo_url && (existing.clan_logo_bg ?? null) === payload.clan_logo_bg;
      if (!same) upserts.push(payload);
    });
    for (const i of deletes) {
      const { error } = await sb.from('participants').delete().eq('tournament_id', active.id).eq('slot', i);
      if (error) { setStatus({ kind: 'err', text: error.message }); return false; }
    }
    if (upserts.length) {
      const { error } = await sb.from('participants').upsert(upserts, { onConflict: 'tournament_id,slot' });
      if (error) { setStatus({ kind: 'err', text: error.code === '23505' ? 'Hay un Player Tag repetido en este torneo.' : error.message }); return false; }
    }
    if (deletes.length || upserts.length) { await reload(); void loadLog(); }
    const hh = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setStatus(problems.length ? { kind: 'warn', text: `Guardado hasta donde se pudo (${hh}). Falta completar: ${problems.join(' · ')}` } : { kind: 'ok', text: `Todo guardado automáticamente a las ${hh}.` });
    return !problems.length;
  }

  async function uploadLogo(i: number, file: File) {
    if (!active) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) return void fail('El logo tiene que ser PNG, JPG o WEBP.');
    if (file.size > 1_000_000) return void fail('El logo pesa más de 1 MB. Probá exportarlo como JPG.');
    const info = await analyzeImage(file).catch(() => ({ w: 0, h: 0, bg: '#0b1445' }));
    const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    const path = `${active.id}/${i + 1}-${Date.now()}.${ext}`;
    const { error } = await sb.storage.from('clan-logos').upload(path, file, { contentType: file.type, upsert: false });
    if (error) return void fail(error.message);
    setRow(i, { logo: sb.storage.from('clan-logos').getPublicUrl(path).data.publicUrl, logoBg: info.bg });
    const square = info.w > 0 && Math.abs(info.w - info.h) / Math.max(info.w, info.h) < 0.05;
    toast(square ? `Logo subido (${info.w}×${info.h}).` : `Logo subido (${info.w}×${info.h}). Lo ideal es 1080×1080; los costados se rellenan con el color de fondo del logo (${info.bg}).`, square ? 'ok' : 'info');
  }

  async function createTournament() {
    if (!newName.trim()) return fail('Escribí el nombre del torneo.');
    const { error } = await sb.from('tournaments').insert({ name: newName.trim(), size: newSize });
    if (error) return fail(error.code === '23505' ? 'Ya hay un torneo activo: finalizalo o borrá el borrador.' : error.message);
    toast('Torneo creado. Cargá los jugadores.', 'ok');
    await reload(); await loadLog();
    return true;
  }

  async function startTournament() {
    if (!active) return false;
    const ok = await autosave();
    if (!ok && !window.confirm('Hay jugadores incompletos que no se van a guardar. ¿Iniciar igual?')) return false;
    if (!window.confirm('Una vez iniciado el torneo no se pueden agregar ni quitar jugadores. ¿Iniciar?')) return false;
    const { error } = await sb.from('tournaments').update({ status: 'live' }).eq('id', active.id);
    if (error) return fail(error.message);
    try { window.localStorage.removeItem(draftKey); } catch { /* nada */ }
    toast('Torneo iniciado. Los resultados se cargan a mano desde cada enfrentamiento.', 'ok');
    await reload(); await loadLog();
    return true;
  }

  async function deleteDraft() {
    if (!active || !window.confirm('¿Borrar este borrador y sus jugadores?')) return false;
    const { error } = await sb.from('tournaments').delete().eq('id', active.id);
    if (error) return fail(error.message);
    try { window.localStorage.removeItem(draftKey); } catch { /* nada */ }
    toast('Borrador eliminado.', 'ok');
    await reload(); await loadLog();
    return true;
  }

  function fillDemo() {
    if (!active) return;
    if (!rows.every(isBlank) && !window.confirm('Esto reemplaza lo que escribiste por jugadores de ejemplo. ¿Continuar?')) return;
    setRows(demoRows(active.size).map((r) => ({ ...r })));
    toast('Jugadores de ejemplo cargados. Son nombres conocidos con Player Tags inventados: sirven solo para probar.', 'info');
  }
  function clearRows() {
    if (!active || !window.confirm('¿Vaciar todos los jugadores del borrador?')) return;
    setRows(Array.from({ length: active.size }, blankRow));
  }

  async function callFn(name: string, body: Record<string, unknown>): Promise<boolean> {
    const { data, error } = await sb.functions.invoke<{ ok?: boolean; error?: string; needs_confirm?: boolean; message?: string }>(name, { body });
    if (error || !data) return fail('No se pudo contactar con el servidor.');
    if (data.needs_confirm) {
      if (window.confirm(`${data.message ?? ''} ¿Querés continuar?`)) return callFn(name, { ...body, confirm: true });
      return false;
    }
    if (data.error) return fail(data.error);
    return true;
  }
  async function generateSchedule() {
    if (!active) return false;
    if (!start) return fail('Elegí primero la fecha y hora de inicio.');
    if (await callFn('schedule', { tournament_id: active.id, action: 'generate', planned_start: new Date(start).toISOString(), est_bo3_min: est3, est_bo5_min: est5 })) {
      toast('Calendario generado.', 'ok');
      await reload(); await loadLog();
      return true;
    }
    return false;
  }
  async function publishSchedule() {
    if (!active) return false;
    if (await callFn('schedule', { tournament_id: active.id, action: 'publish' })) {
      toast('Calendario publicado: desde ahora solo cambia con una reprogramación registrada.', 'ok');
      await reload(); await loadLog();
      return true;
    }
    return false;
  }
  async function reschedule(matchId: string) {
    if (!active) return;
    const v = window.prompt('Nueva fecha y hora, en tu hora local (por ejemplo 2026-12-05 21:30)');
    if (!v) return;
    const d = new Date(v.trim().replace(' ', 'T'));
    if (Number.isNaN(d.getTime())) { fail('Fecha inválida.'); return; }
    const reason = window.prompt('Motivo de la reprogramación');
    if (!reason) return;
    if (await callFn('schedule', { tournament_id: active.id, action: 'reschedule', match_id: matchId, scheduled_at: d.toISOString(), reason })) {
      toast('Partido reprogramado.', 'ok');
      await reload(); await loadLog();
    }
  }

  async function addStaff(e: FormEvent) {
    e.preventDefault();
    const { error } = await sb.from('staff').insert({ email: newEmail.trim().toLowerCase(), role: newRole });
    if (error) { fail(error.message); return; }
    toast('Agregado. Tiene que crear su cuenta con ese correo.', 'ok');
    setNewEmail('');
    await loadStaff(); await loadLog();
  }
  async function changeRole(email: string, role: string) {
    const { error } = await sb.from('staff').update({ role }).eq('email', email);
    if (error) { fail(error.message); return; }
    toast('Rol actualizado.', 'ok');
    await loadStaff(); await loadLog();
  }
  async function removeStaff(email: string) {
    const { error } = await sb.from('staff').delete().eq('email', email);
    if (error) return fail(error.message);
    toast('Quitado del personal.', 'ok');
    await loadStaff(); await loadLog();
    return true;
  }

  const tandas = groupTandas(schedule.map((s) => ({ id: s.match_id, start: Date.parse(s.scheduled_at), conditional: s.conditional })));
  const defOf = (id: string) => defs.find((d) => d.id === id);

  return (
    <div className="page wide">
      <div className="row between">
        <h2>Panel del torneo</h2>
        <Btn variant="ghost" onClick={() => sb.auth.signOut()}>Salir ({auth.email} · {roleName(auth.role ?? '')})</Btn>
      </div>
      <p className="mut"><Req /> Campo obligatorio. Los demás son opcionales.</p>

      {!active && auth.canOrganize && (
        <section className="card">
          <h3>Nuevo torneo</h3>
          {t?.status === 'finished' && <p className="mut">El último torneo ({t.name}) terminó y queda guardado en el historial.</p>}
          <label>Nombre del torneo <Req /> <input value={newName} onChange={(e) => setNewName(e.target.value)} /></label>
          <label>Cantidad de jugadores <Req />
            <select value={newSize} onChange={(e) => setNewSize(Number(e.target.value) === 16 ? 16 : 8)}>
              <option value={8}>8 jugadores</option>
              <option value={16}>16 jugadores</option>
            </select>
          </label>
          <Btn onClick={createTournament}>Crear torneo</Btn>
        </section>
      )}

      {active && (
        <section className="card">
          <h3>{active.name} · {draft ? 'Borrador' : 'En curso'} · {active.size} jugadores</h3>
          {draft && <p className="mut">Cargá los jugadores en orden: el lugar 1 juega contra el 2 (llave A), el 3 contra el 4, y así. Dejá una fila vacía para un pase libre. <b>Lo que escribas se guarda solo.</b></p>}
          {live && <p className="mut">Torneo iniciado. Solo se pueden corregir los datos de los jugadores (requiere ser administrador).</p>}
          <div className="ptable">
            <div className="prow head">
              <span>#</span><span>Nombre visible <Req /></span><span>Player Tag <Req /></span><span>Clan</span><span>Código del clan</span><span>País</span><span>Logo del clan</span>
            </div>
            {rows.map((r, i) => {
              const locked = live && !participants.some((p) => p.slot === i);
              const pr = problemOf(r);
              return (
                <div className={'prow' + (pr ? ' bad' : '')} key={i}>
                  <b>{i + 1}</b>
                  <input placeholder="Obligatorio" aria-label={`Jugador ${i + 1}: nombre visible`} value={r.name} disabled={locked} onChange={(e) => setRow(i, { name: e.target.value })} />
                  <input placeholder="#TAG (obligatorio)" aria-label={`Jugador ${i + 1}: Player Tag`} value={r.tag} disabled={locked} onChange={(e) => setRow(i, { tag: e.target.value })} />
                  <input placeholder="Opcional" aria-label={`Jugador ${i + 1}: clan`} value={r.clan} disabled={locked} onChange={(e) => setRow(i, { clan: e.target.value })} />
                  <input placeholder="#CLAN (recomendado)" aria-label={`Jugador ${i + 1}: código del clan`} value={r.clanTag} disabled={locked} onChange={(e) => setRow(i, { clanTag: e.target.value })} />
                  <CountrySelect value={r.country} disabled={locked} onChange={(c) => setRow(i, { country: c })} />
                  <span className="logocell">
                    {r.logo && (
                      <span className="thumb" style={r.logoBg ? { background: r.logoBg } : undefined}>
                        <img src={r.logo} alt="Logo del clan" />
                        {!locked && <button type="button" className="x" aria-label="Quitar logo" onClick={() => setRow(i, { logo: '', logoBg: '' })}>✕</button>}
                      </span>
                    )}
                    <label className="file">{r.logo ? 'Cambiar' : 'Subir logo'}
                      <input type="file" accept="image/png,image/jpeg,image/webp" disabled={locked} onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadLogo(i, f); e.target.value = ''; }} />
                    </label>
                  </span>
                </div>
              );
            })}
          </div>
          <p className="mut">Logo del clan: resolución recomendada <b>1080 × 1080 px</b> (cuadrada; PNG, JPG o WEBP; hasta 1 MB). Si no es cuadrada, los costados se rellenan con el color de fondo del logo. El código del clan (por ejemplo #ABC123) permite mostrar el emblema actual del clan si no cargás logo.</p>
          {status && <p className={'astatus ' + status.kind}>{status.text}</p>}
          <div className="row">
            {auth.canOrganize && <Btn onClick={autosave}>Guardar ahora</Btn>}
            {draft && auth.canOrganize && <Btn variant="ghost" onClick={fillDemo}>Rellenar con jugadores de prueba</Btn>}
            {draft && auth.canOrganize && <Btn variant="ghost" onClick={clearRows}>Vaciar</Btn>}
            {draft && auth.canOrganize && <Btn onClick={startTournament}>Iniciar torneo</Btn>}
            {draft && auth.canOrganize && <Btn variant="ghost" onClick={deleteDraft}>Borrar borrador</Btn>}
          </div>
          {live && <p className="mut">Los resultados se cargan a mano: tocá el enfrentamiento en el bracket y abrí «Partidas de la serie». Solo lo ven los administradores y colaboradores.</p>}
        </section>
      )}

      {active && auth.canOrganize && (
        <section className="card">
          <h3>Calendario</h3>
          <p className="mut">Se arma solo a partir del inicio: lo que puede jugarse a la vez forma una <b>tanda</b> y empieza a la misma hora. Los horarios se muestran en tu zona ({tz}).</p>
          <div className="row">
            <label className="inl">Inicio previsto <Req /> (hora de tu navegador)
              <input type="datetime-local" value={start} disabled={!!active.schedule_published_at} onChange={(e) => setStart(e.target.value)} />
            </label>
            <label className="inl">Minutos estimados de un BO3 <Req />
              <input type="number" min={5} max={240} value={est3} disabled={!!active.schedule_published_at} onChange={(e) => setEst3(Number(e.target.value))} />
            </label>
            <label className="inl">Minutos estimados de un BO5 <Req />
              <input type="number" min={5} max={400} value={est5} disabled={!!active.schedule_published_at} onChange={(e) => setEst5(Number(e.target.value))} />
            </label>
          </div>
          <p className="mut">Son estimaciones para ordenar el calendario (por defecto 30 y 50 minutos): cada partido empieza cuando, en el peor caso, terminan los que lo alimentan.</p>
          <div className="row">
            <Btn onClick={generateSchedule}>{schedule.length ? 'Regenerar calendario' : 'Generar calendario'}</Btn>
            {schedule.length > 0 && !active.schedule_published_at && <Btn onClick={publishSchedule}>Publicar calendario</Btn>}
          </div>
          {active.schedule_published_at && <p className="mut">Publicado el {fmtDate(active.schedule_published_at, tz)}. Cualquier cambio queda registrado con su motivo.</p>}
          {tandas.map((tn, i) => (
            <div className="tanda" key={tn.start}>
              <h4>Tanda {i + 1}: {fmtDate(new Date(tn.start).toISOString(), tz, true)}{tn.conditional ? ' · solo si hace falta' : ''}</h4>
              <ul>
                {tn.ids.map((id) => (
                  <li key={id}>
                    <span>{defOf(id)?.label ?? id}</span> <small>BO{defOf(id)?.bestOf}</small>
                    {auth.canAdmin && active.schedule_published_at && <Btn variant="ghost" onClick={() => reschedule(id)}>Reprogramar</Btn>}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}

      {auth.isOwner && (
        <section className="card">
          <h3>Personal y roles</h3>
          <p className="mut">Los <b>administradores (colaboradores)</b> son los únicos, junto con el dueño, que pueden cargar el resultado de cada partida.</p>
          <ul className="plain">
            {staff.map((s) => (
              <li key={s.email} className="row">
                <span>{s.email}</span>
                {s.role === 'owner' ? <em>Dueño</em> : (
                  <>
                    <select value={s.role} onChange={(e) => void changeRole(s.email, e.target.value)}>
                      {ROLES.map((r) => <option key={r.v} value={r.v}>{r.t}</option>)}
                    </select>
                    <Btn variant="ghost" onClick={() => removeStaff(s.email)}>Quitar</Btn>
                  </>
                )}
              </li>
            ))}
          </ul>
          <form className="row" onSubmit={(e) => void addStaff(e)}>
            <input type="email" required placeholder="correo@ejemplo.com (obligatorio)" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} />
            <select value={newRole} onChange={(e) => setNewRole(e.target.value as Role)}>
              {ROLES.map((r) => <option key={r.v} value={r.v}>{r.t}</option>)}
            </select>
            <button type="submit">Agregar</button>
          </form>
        </section>
      )}

      <section className="card">
        <h3>Registro de cambios</h3>
        <div className="tblwrap">
          <table className="tbl">
            <thead><tr><th>Fecha</th><th>Quién</th><th>Acción</th><th>Tabla</th><th>Clave</th></tr></thead>
            <tbody>
              {log.map((l) => (
                <tr key={l.id}>
                  <td>{fmtDate(l.at, tz)}</td><td>{l.actor}</td><td>{l.action}</td><td>{l.table_name}</td><td>{l.row_key ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
