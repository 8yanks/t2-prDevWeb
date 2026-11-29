import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'

test('recherche d’ingrédients avec le filtre q', { timeout: 10000 }, async t => {
  const server = spawn(process.execPath, ['server/index.js'], {
    env: { ...process.env, DB_PATH: ':memory:', PORT: '0', ADMIN_EMAIL: 'admin@example.test',
      ADMIN_PASSWORD: 'admin-test-password', SECURE_COOKIE: 'false' },
  })
  t.after(() => server.kill())
  const [output] = await Promise.race([
    once(server.stdout, 'data'),
    once(server, 'exit').then(([code]) => { throw new Error('API arrêtée avec le code ' + code) }),
  ])
  const base = 'http://127.0.0.1:' + output.toString().match(/\d+/)[0] + '/api/'
  function request(path, { method = 'GET', body, cookie } = {}) {
    const headers = {}
    if (body) headers['Content-Type'] = 'application/json'
    if (cookie) headers.Cookie = cookie
    return fetch(base + path, { method, headers, body: body && JSON.stringify(body) })
  }
  async function cookieFor(path, body) {
    const response = await request('auth/' + path, { method: 'POST', body })
    assert.ok(response.ok)
    return response.headers.get('set-cookie').split(';')[0]
  }
  const adminCookie = await cookieFor('login', { email: 'admin@example.test', password: 'admin-test-password' })
  const userCookie = await cookieFor('register', { email: 'member@example.test', password: 'user-test-password' })
  for (const name of ['Sel', 'Paprika', 'Poivre']) {
    assert.equal((await request('ingredients', { method: 'POST', cookie: adminCookie, body: { name } })).status, 201)
  }
  async function search(q) {
    const response = await request('ingredients?q=' + encodeURIComponent(q), { cookie: userCookie })
    assert.equal(response.status, 200)
    return (await response.json()).map(ingredient => ingredient.name)
  }

  assert.deepEqual(await search(''), ['Paprika', 'Poivre', 'Sel'])
  assert.deepEqual(await search('pap'), ['Paprika'])
  assert.deepEqual(await search('PAP'), ['Paprika'])
  assert.deepEqual(await search('  pap  '), ['Paprika'])
  assert.deepEqual(await search('sucre'), [])
  assert.deepEqual(await search('%'), [])
  assert.equal((await request('ingredients?q=pap')).status, 401)
  assert.equal((await request('ingredients?q=a&q=b', { cookie: userCookie })).status, 400)
  assert.equal((await request('ingredients?q=' + 'a'.repeat(101), { cookie: userCookie })).status, 400)
  assert.equal((await request('ingredients', { method: 'POST', cookie: userCookie, body: { name: 'Sucre' } })).status, 403)
})
