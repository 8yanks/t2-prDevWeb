import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'

test('catégories et favoris des recettes', { timeout: 10000 }, async t => {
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
  const owner = await cookieFor('register', { email: 'owner@example.test', password: 'owner-test-password' })
  const other = await cookieFor('register', { email: 'other@example.test', password: 'other-test-password' })
  const recipe = { title: 'Tarte aux pommes', instructions: 'Cuire 30 min.', public: true, ingredientIds: [] }

  assert.equal((await request('recipes', { method: 'POST', cookie: owner, body: { ...recipe, category: 'Goûter' } })).status, 400)
  const created = await request('recipes', { method: 'POST', cookie: owner, body: { ...recipe, category: 'Dessert' } })
  assert.equal(created.status, 201)
  const { id, category } = await created.json()
  assert.equal(category, 'Dessert')
  const withoutCategory = await request('recipes', { method: 'POST', cookie: owner, body: recipe })
  assert.equal((await withoutCategory.json()).category, null)
  const updated = await request('recipes/' + id, { method: 'PUT', cookie: owner, body: { ...recipe, category: 'Plat' } })
  assert.equal((await updated.json()).category, 'Plat')

  const favorite = (cookie, method, recipeId = id) => request('recipes/' + recipeId + '/favorite', { method, cookie })
  assert.equal((await favorite(undefined, 'PUT')).status, 401)
  assert.equal((await favorite(other, 'PUT', 9999)).status, 404)
  assert.equal((await favorite(other, 'PUT')).status, 204)
  assert.equal((await favorite(other, 'PUT')).status, 204)
  const isFavorite = async cookie => (await (await request('recipes/' + id, { cookie })).json()).favorite
  assert.equal(await isFavorite(other), true)
  assert.equal(await isFavorite(owner), false)
  assert.equal(await isFavorite(undefined), false)

  await request('recipes/' + id, { method: 'PUT', cookie: owner, body: { ...recipe, public: false } })
  assert.equal((await favorite(other, 'PUT')).status, 404)
  await request('recipes/' + id, { method: 'PUT', cookie: owner, body: recipe })
  assert.equal((await favorite(other, 'DELETE')).status, 204)
  assert.equal(await isFavorite(other), false)
})