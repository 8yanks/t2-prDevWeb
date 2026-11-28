import { mountFeatures } from './features.js'
import express from 'express'
import { scrypt, randomBytes, createHash, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

const deriveKey = promisify(scrypt)
const databasePath = process.env.DB_PATH || 'data/pantry.sqlite'
mkdirSync(dirname(databasePath), { recursive: true })
const db = new DatabaseSync(databasePath)
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    salt TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('User', 'Admin'))
  ) STRICT;
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires INTEGER NOT NULL
  ) STRICT;
`)

const app = express()
app.disable('x-powered-by')
app.use(express.json({ limit: '16kb' }))

const byEmail = db.prepare('SELECT * FROM users WHERE email = ?')
const addUser = db.prepare('INSERT INTO users (email, salt, password_hash, role) VALUES (?, ?, ?, ?) RETURNING id, email, role')
const findSession = db.prepare(`
  SELECT users.id, users.email, users.role FROM sessions
  JOIN users ON users.id = sessions.user_id
  WHERE token_hash = ? AND expires > ?
`)
const createSession = db.prepare('INSERT INTO sessions VALUES (?, ?, ?)')
const deleteSession = db.prepare('DELETE FROM sessions WHERE token_hash = ?')
const clearExpired = db.prepare('DELETE FROM sessions WHERE expires <= ?')
const sessionDuration = 12 * 60 * 60 * 1000
const hashToken = token => createHash('sha256').update(token).digest('hex')

function sessionHash(req) {
  const token = req.headers.cookie?.match(/(?:^|;\s*)session=([a-f0-9]{64})(?:;|$)/)?.[1]
  return token ? hashToken(token) : null
}

function credentials(body) {
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
  const password = body?.password
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 ||
      typeof password !== 'string' || password.length < 12 || password.length > 128) return null
  return { email, password }
}

async function saveUser(email, password, role) {
  const salt = randomBytes(16).toString('hex')
  const hash = await deriveKey(password, salt, 64)
  return addUser.get(email, salt, hash.toString('hex'), role)
}

const cookieOptions = {
  httpOnly: true,
  sameSite: 'strict',
  secure: process.env.SECURE_COOKIE === 'true',
  path: '/api',
}

function signIn(res, user, status) {
  const now = Date.now()
  const token = randomBytes(32).toString('hex')
  clearExpired.run(now)
  createSession.run(hashToken(token), user.id, now + sessionDuration)
  res.cookie('session', token, { ...cookieOptions, maxAge: sessionDuration })
  res.status(status).json({ id: user.id, email: user.email, role: user.role })
}

app.use('/api/auth', (req, res, next) => {
  res.set('Cache-Control', 'no-store')
  next()
})

app.post('/api/auth/register', async (req, res) => {
  const input = credentials(req.body)
  if (!input) return res.status(400).json({ error: 'Adresse e-mail ou mot de passe invalide.' })
  let user
  try {
    user = await saveUser(input.email, input.password, 'User')
  } catch (error) {
    if (error.errcode === 2067) return res.status(409).json({ error: 'Cette adresse est déjà utilisée.' })
    throw error
  }
  deleteSession.run(sessionHash(req))
  signIn(res, user, 201)
})

app.post('/api/auth/login', async (req, res) => {
  const input = credentials(req.body)
  if (!input) return res.status(401).json({ error: 'Identifiants invalides.' })
  const user = byEmail.get(input.email)
  const candidate = await deriveKey(input.password, user?.salt ?? 'unregistered-account', 64)
  if (!user || !timingSafeEqual(candidate, Buffer.from(user.password_hash, 'hex'))) {
    return res.status(401).json({ error: 'Identifiants invalides.' })
  }
  deleteSession.run(sessionHash(req))
  signIn(res, user, 200)
})

app.get('/api/auth/session', (req, res) => {
  const user = findSession.get(sessionHash(req), Date.now())
  if (!user) return res.status(401).json({ error: 'Connexion requise.' })
  res.json(user)
})

app.delete('/api/auth/session', (req, res) => {
  deleteSession.run(sessionHash(req))
  res.clearCookie('session', cookieOptions).status(204).end()
})

mountFeatures(app, db, req => findSession.get(sessionHash(req), Date.now()))

app.use('/api', (req, res) => res.status(404).json({ error: 'Route inconnue.' }))
app.use(express.static(resolve('dist')))
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error)
  if (error.status === 400 || error.status === 413) {
    return res.status(error.status).json({ error: 'Corps de requête invalide.' })
  }
  console.error(error.message)
  res.status(500).json({ error: 'Erreur interne.' })
})

if (process.env.ADMIN_EMAIL || process.env.ADMIN_PASSWORD) {
  const admin = credentials({ email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD })
  if (!admin) throw new Error('Identifiants du compte administrateur invalides.')
  const existing = byEmail.get(admin.email)
  if (!existing) await saveUser(admin.email, admin.password, 'Admin')
  else if (existing.role !== 'Admin') throw new Error('Adresse administrateur déjà utilisée par un compte utilisateur.')
}

const server = app.listen(Number(process.env.PORT || 3001), '127.0.0.1', () => {
  console.log('API sur le port ' + server.address().port)
})
