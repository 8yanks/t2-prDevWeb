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
  const [register, setRegister] = useState(false)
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
      setUser(await api(register ? 'register' : 'login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      }))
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

  return (
    <main>
      <header><h1>Panier &amp; Paprika</h1><p>Recettes et listes de courses</p></header>
      <section aria-labelledby="account">
        {loading ? <p role="status">Chargement…</p> : user ? <>
          <h2 id="account">Mon compte</h2>
          <p>{user.email}</p>
          <p>{user.role === 'Admin' ? 'Administrateur' : 'Utilisateur'}</p>
          <button type="button" onClick={logout} disabled={busy}>Se déconnecter</button>
        </> : <>
          <h2 id="account">{register ? 'Créer un compte' : 'Se connecter'}</h2>
          <form onSubmit={submit} key={String(register)}>
            <label>Adresse e-mail<input type="email" name="email" autoComplete="username" maxLength={254} required /></label>
            <label>Mot de passe<input type="password" name="password" minLength={12} maxLength={128}
              autoComplete={register ? 'new-password' : 'current-password'} required /></label>
            {register && <small>Au moins 12 caractères.</small>}
            <button type="submit" disabled={busy}>{register ? 'Créer mon compte' : 'Se connecter'}</button>
          </form>
          <button className="secondary" type="button" disabled={busy} onClick={() => {
            setRegister(!register)
            setError('')
          }}>{register ? 'J’ai déjà un compte' : 'Créer un compte'}</button>
        </>}
        {error && <p role="alert" className="error">{error}</p>}
      </section>
      {!loading && <Pantry key={user?.id ?? 'guest'} user={user} />}
    </main>
  )
}

createRoot(document.getElementById('root')).render(<App />)
