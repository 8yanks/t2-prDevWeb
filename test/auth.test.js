import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'

test('inscription, rôles et révocation de session', { timeout: 10000 }, async t => {
  const server = spawn(process.execPath, ['server/index.js'], {
    env: { ...process.env, DB_PATH: ':memory:', PORT: '0', ADMIN_EMAIL: 'admin@example.test',
      ADMIN_PASSWORD: 'admin-test-password', SECURE_COOKIE: 'false' },
  })
  t.after(() => server.kill())
  const [output] = await Promise.race([
    once(server.stdout, 'data'),
    once(server, 'exit').then(([code]) => { throw new Error('API arrêtée avec le code ' + code) }),
  ])
  const base = 'http://127.0.0.1:' + output.toString().match(/\d+/)[0] + '/api/auth/'
  function request(path, { method = 'GET', body, cookie } = {}) {
    const headers = {}
    if (body) headers['Content-Type'] = 'application/json'
    if (cookie) headers.Cookie = cookie
    return fetch(base + path, { method, headers, body: body && JSON.stringify(body) })
  }

  const credentials = { email: 'member@example.test', password: 'user-test-password', role: 'Admin' }
  const registration = await request('register', { method: 'POST', body: credentials })
  assert.equal(registration.status, 201)
  assert.deepEqual(await registration.json(), { id: 2, email: credentials.email, role: 'User' })
  const session = registration.headers.get('set-cookie')
  assert.match(session, /HttpOnly/i)
  assert.match(session, /SameSite=Strict/i)
  const cookie = session.split(';')[0]

  assert.equal((await request('session')).status, 401)
  assert.equal((await request('session', { cookie })).status, 200)
  assert.equal((await request('register', { method: 'POST', body: credentials })).status, 409)
  assert.equal((await request('session', { method: 'DELETE', cookie })).status, 204)
  assert.equal((await request('session', { cookie })).status, 401)

  const login = await request('login', { method: 'POST', body: credentials })
  assert.equal(login.status, 200)
  assert.equal((await login.json()).role, 'User')
  assert.equal((await request('login', { method: 'POST', body: {
    ...credentials, password: 'wrong-test-password',
  } })).status, 401)
  const adminLogin = await request('login', { method: 'POST', body: {
    email: 'admin@example.test', password: 'admin-test-password',
  } })
  assert.equal(adminLogin.status, 200)
  assert.equal((await adminLogin.json()).role, 'Admin')
})
