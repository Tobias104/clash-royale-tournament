import { useState } from 'react';
import type { FormEvent } from 'react';
import { sb } from './supabase';

export default function Login() {
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [msg, setMsg] = useState('');

  async function go(kind: 'in' | 'up', e?: FormEvent) {
    e?.preventDefault();
    const { error } =
      kind === 'in'
        ? await sb.auth.signInWithPassword({ email: email.trim(), password: pw })
        : await sb.auth.signUp({ email: email.trim(), password: pw });
    setMsg(error ? error.message : kind === 'up' ? 'Cuenta creada. Confirmá tu correo y después ingresá.' : '');
  }

  return (
    <form className="card" onSubmit={(e) => void go('in', e)}>
      <h2>Ingresar</h2>
      <label>Correo <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
      <label>Contraseña <input type="password" required minLength={6} value={pw} onChange={(e) => setPw(e.target.value)} /></label>
      <div className="row">
        <button type="submit">Ingresar</button>
        <button type="button" className="ghost" onClick={() => void go('up')}>Crear cuenta</button>
      </div>
      {msg && <p className="mut">{msg}</p>}
    </form>
  );
}
