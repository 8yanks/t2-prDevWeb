import Pantry from './Pantry.jsx'
import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './style.css'

async function api(path, options) {
  const response = await fetch('/api/auth/' + path, options)
  if (response.status === 204) return null
  const data = await response.json()
  if (!response.ok) throw Object.assign(new Error(data.error), { status: response.status })
  return data
}

function App() {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [authView, setAuthView] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    api('session').then(setUser).catch(error => {
      if (error.status !== 401) setError('Impossible de joindre le serveur.')
    }).finally(() => setLoading(false))
  }, [])

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    const values = Object.fromEntries(new FormData(event.currentTarget))
    try {
      setUser(await api(authView === 'register' ? 'register' : 'login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      }))
      setAuthView(null)
    } catch (error) {
      setError(error.status ? error.message : 'Impossible de joindre le serveur.')
    } finally {
      setBusy(false)
    }
  }

  async function logout() {
    setBusy(true)
    setError('')
    try {
      await api('session', { method: 'DELETE' })
      setUser(null)
    } catch {
      setError('La déconnexion a échoué. Réessaie.')
    } finally {
      setBusy(false)
    }
  }

  function openAuth(view) {
    setAuthView(view)
    setError('')
  }

  const register = authView === 'register'
  const showAuth = !loading && !user && authView

  return <>
    <header className="topbar">
      <div className="topbar-inner">
        <div className="brand">
          <h1>Panier &amp; Paprika</h1>
          <p>Recettes et listes de courses</p>
        </div>
        {!loading && (user ? <div className="account">
          <span className="avatar" aria-hidden="true">{user.email[0].toUpperCase()}</span>
          <span className="account-text">
            <strong>{user.email}</strong>
            <small>{user.role === 'Admin' ? 'Administrateur' : 'Utilisateur'}</small>
          </span>
          <button type="button" className="secondary" onClick={logout} disabled={busy}>Se déconnecter</button>
        </div> : showAuth ? <div className="account">
          <button type="button" className="secondary" onClick={() => openAuth(null)}>← Retour aux recettes</button>
        </div> : <div className="account">
          <button type="button" className="secondary" onClick={() => openAuth('register')}>Créer un compte</button>
          <button type="button" onClick={() => openAuth('login')}>Se connecter</button>
        </div>)}
      </div>
    </header>
    <main>
      {loading && <p role="status">Chargement…</p>}
      {error && !showAuth && <p role="alert" className="error">{error}</p>}
      {showAuth && <section className="auth" aria-labelledby="auth-title">
        <div className="auth-tabs" role="group" aria-label="Formulaire">
          <button type="button" aria-pressed={!register} onClick={() => openAuth('login')}>Se connecter</button>
          <button type="button" aria-pressed={register} onClick={() => openAuth('register')}>Créer un compte</button>
        </div>
        <h2 id="auth-title">{register ? 'Créer un compte' : 'Bon retour !'}</h2>
        <p className="muted">{register
          ? 'Crée ton compte pour enregistrer tes recettes, tes favoris et tes listes.'
          : 'Connecte-toi pour retrouver tes recettes, tes favoris et tes listes.'}</p>
        <form onSubmit={submit} key={authView}>
          <label>Adresse e-mail<input type="email" name="email" autoComplete="username" maxLength={254} required /></label>
          <label>Mot de passe<input type="password" name="password" minLength={12} maxLength={128}
            autoComplete={register ? 'new-password' : 'current-password'} required /></label>
          {register && <small>Au moins 12 caractères.</small>}
          <button type="submit" disabled={busy}>{register ? 'Créer mon compte' : 'Se connecter'}</button>
        </form>
        {error && <p role="alert" className="error">{error}</p>}
        <p className="muted switch">{register ? 'Déjà un compte ? ' : 'Pas encore de compte ? '}
          <button type="button" className="link" onClick={() => openAuth(register ? 'login' : 'register')}>
            {register ? 'Se connecter' : 'Créer un compte'}
          </button>
        </p>
        <div className="demo">
          <strong>Comptes de démo</strong> (après <code>npm run seed</code>)<br />
          user@demo.test · demo-user-password<br />
          admin@demo.test · demo-admin-password
        </div>
      </section>}
      {!loading && !showAuth && <Pantry key={user?.id ?? 'guest'} user={user} />}
    </main>
  </>
}

createRoot(document.getElementById('root')).render(<App />)
