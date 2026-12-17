import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createClient } from '@supabase/supabase-js';
import './style.css';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';
const supabase = supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;

function Logo() {
  return <div className="brand-mark" aria-label="KOBROS"><span>₭</span><i>✦</i></div>;
}

function App() {
  const [session, setSession] = useState(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState('login');
  const [items, setItems] = useState([]);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const configured = Boolean(supabase);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({data}) => setSession(data.session));
    const {data:{subscription}} = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => subscription.unsubscribe();
  }, []);

  async function loadItems() {
    if (!session || !supabase) return;
    const {data,error} = await supabase.from('kobros_backups').select('id,title,content,created_at').order('created_at',{ascending:false});
    if (error) setNotice(error.message); else setItems(data || []);
  }
  useEffect(() => { loadItems(); }, [session]);

  function toggleAuthMode() {
    setMode(current => current === 'login' ? 'signup' : 'login');
    setNotice('');
  }

  async function authenticate(e) {
    e.preventDefault(); setBusy(true); setNotice('');
    try {
      const result = mode === 'signup'
        ? await supabase.auth.signUp({email:email.trim(),password})
        : await supabase.auth.signInWithPassword({email:email.trim(),password});
      if (result.error) throw result.error;
      if (mode === 'signup' && !result.data.session) setNotice('Revisa tu correo para confirmar la cuenta y luego inicia sesión.');
    } catch (err) { setNotice(err.message || 'No fue posible completar el acceso.'); }
    finally { setBusy(false); }
  }

  async function saveBackup(e) {
    e.preventDefault();
    if (!title.trim() || !body.trim()) { setNotice('Escribe un título y el contenido del respaldo.'); return; }
    setBusy(true); setNotice('');
    const {error} = await supabase.from('kobros_backups').insert({user_id:session.user.id,title:title.trim(),content:body.trim()});
    if (error) setNotice(error.message);
    else { setTitle(''); setBody(''); setNotice('Respaldo guardado en tu cuenta.'); await loadItems(); }
    setBusy(false);
  }

  async function removeBackup(id) {
    if (!confirm('¿Eliminar este respaldo de tu cuenta?')) return;
    const {error} = await supabase.from('kobros_backups').delete().eq('id',id);
    if (error) setNotice(error.message); else { setNotice('Respaldo eliminado.'); await loadItems(); }
  }

  async function signOut() { await supabase.auth.signOut(); setItems([]); }

  if (!configured) return <main className="setup"><Logo/><p className="eyebrow">TU INFORMACIÓN, CONTIGO</p><h1>KOBROS</h1><p>La aplicación ya está preparada. Falta conectar las variables seguras de Supabase en la compilación para activar cuentas y respaldos.</p><div className="notice">Configuración pendiente: VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY.</div></main>;

  return <main className="shell">
    <header className="topbar"><div className="brand"><Logo/><div><strong>KOBROS</strong><small>Tu información protegida</small></div></div>{session && <button className="ghost" onClick={signOut}>Salir</button>}</header>
    {!session ? <section className="auth-card">
      <p className="eyebrow">BIENVENIDO</p><h1>{mode === 'login' ? 'Entra a tu espacio' : 'Crea tu cuenta'}</h1>
      <p className="muted">Tus respaldos quedan asociados a tu cuenta y solo tú puedes consultarlos.</p>
      <form onSubmit={authenticate}>
        <label>Correo electrónico<input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="tucorreo@ejemplo.com"/></label>
        <label>Contraseña<input type="password" autoComplete={mode==='login'?'current-password':'new-password'} minLength="8" required value={password} onChange={e=>setPassword(e.target.value)} placeholder="Mínimo 8 caracteres"/></label>
        <button type="submit" className="primary" disabled={busy}>{busy?'Un momento…':mode==='login'?'Iniciar sesión':'Crear cuenta'}</button>
      </form>
      <button type="button" className="switch" onClick={toggleAuthMode} aria-label={mode === 'login' ? 'Cambiar a crear cuenta' : 'Volver a iniciar sesión'}>{mode==='login'?'¿No tienes cuenta? Crear una':'Ya tengo cuenta. Iniciar sesión'}</button>
    </section> : <section className="workspace">
      <div className="welcome"><div><p className="eyebrow">ESPACIO PERSONAL</p><h1>Mis respaldos</h1><p className="muted">{session.user.email}</p></div><div className="secure">● Sincronizado</div></div>
      <form className="backup-form" onSubmit={saveBackup}><h2>Nuevo respaldo</h2><label>Título<input value={title} onChange={e=>setTitle(e.target.value)} placeholder="Ej. Información importante" maxLength="90"/></label><label>Contenido<textarea value={body} onChange={e=>setBody(e.target.value)} rows="4" placeholder="Escribe la información que deseas guardar…"/></label><button className="primary" disabled={busy}>{busy?'Guardando…':'Guardar respaldo'}</button></form>
      <div className="list-head"><h2>Guardados</h2><span>{items.length}</span></div>
      {items.length===0?<div className="empty"><div>▤</div><strong>Aún no tienes respaldos</strong><p>Cuando guardes uno, aparecerá aquí.</p></div>:<div className="backup-list">{items.map(item=><article className="backup" key={item.id}><div><h3>{item.title}</h3><p>{item.content}</p><small>{new Date(item.created_at).toLocaleString('es-CO')}</small></div><button className="delete" onClick={()=>removeBackup(item.id)}>Eliminar</button></article>)}</div>}
    </section>}
    {notice && <div className="notice" role="status">{notice}</div>}
    <footer>🔒 Tus datos están separados por cuenta. No compartas tu contraseña.</footer>
  </main>;
}

createRoot(document.getElementById('root')).render(<App/>);
// Rebuild after Supabase publishable-key update.
