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
  const adminCookie = adminLogin.headers.get('set-cookie').split(';')[0]
  const userCookie = login.headers.get('set-cookie').split(';')[0]
  const second = await request('register', { method: 'POST', body: {
    email: 'other@example.test', password: 'other-test-password',
  } })
  assert.equal(second.status, 201)
  const otherCookie = second.headers.get('set-cookie').split(';')[0]
  const endpoint = (path, options) => request('../' + path, options)

  assert.equal((await endpoint('ingredients', { method: 'POST', cookie: userCookie, body: { name: 'Paprika' } })).status, 403)
  const ingredient = await endpoint('ingredients', { method: 'POST', cookie: adminCookie, body: { name: 'Paprika' } })
  assert.equal(ingredient.status, 201)
  const { id: ingredientId } = await ingredient.json()
  const body = { title: 'Riz au paprika', instructions: 'Cuire le riz.', public: false, ingredientIds: [ingredientId] }
  const created = await endpoint('recipes', { method: 'POST', cookie: userCookie, body })
  assert.equal(created.status, 201)
  const { id: recipeId } = await created.json()
  const recipe = 'recipes/' + recipeId
  assert.equal((await endpoint(recipe, { cookie: otherCookie })).status, 404)
  assert.equal((await endpoint(recipe, { cookie: adminCookie })).status, 404)
  assert.deepEqual(await (await endpoint('recipes')).json(), [])

  const listCreated = await endpoint('shopping-lists', { method: 'POST', cookie: otherCookie, body: { name: 'Marché' } })
  assert.equal(listCreated.status, 201)
  const list = 'shopping-lists/' + (await listCreated.json()).id
  assert.equal((await endpoint(list, { cookie: userCookie })).status, 404)
  assert.equal((await endpoint(list, { method: 'DELETE', cookie: adminCookie })).status, 404)
  assert.equal((await endpoint(list + '/items', { method: 'POST', cookie: userCookie, body: { name: 'Riz' } })).status, 404)
  const importRecipe = () => endpoint(list + '/imports', { method: 'POST', cookie: otherCookie, body: { recipeId } })
  assert.equal((await importRecipe()).status, 404)
  assert.equal((await endpoint(recipe, { method: 'PUT', cookie: userCookie, body: { ...body, public: true } })).status, 200)
  assert.equal((await endpoint(recipe)).status, 200)
  assert.equal((await endpoint(recipe, { method: 'PUT', cookie: otherCookie, body })).status, 404)
  assert.equal((await endpoint('ingredients/' + ingredientId, { method: 'DELETE', cookie: adminCookie })).status, 409)
  assert.equal((await importRecipe()).status, 200)
  const imported = await importRecipe()
  assert.equal(imported.status, 200)
  const { items } = await imported.json()
  assert.equal(items.length, 1)
  assert.equal(items[0].name, 'Paprika')
  const checked = await endpoint(list + '/items/' + items[0].id, { method: 'PATCH', cookie: otherCookie, body: { checked: true } })
  assert.equal(checked.status, 200)
  assert.equal((await checked.json()).items[0].checked, 1)
  const itemPath = list + '/items/' + items[0].id
  const rename = (name, cookie = otherCookie) => endpoint(itemPath, { method: 'PATCH', cookie, body: { name } })
  assert.equal((await rename('Paprika fumé', userCookie)).status, 404)
  assert.equal((await rename('   ')).status, 400)
  const renamed = await rename('Paprika fumé')
  assert.equal(renamed.status, 200)
  assert.deepEqual((await renamed.json()).items[0], { ...items[0], name: 'Paprika fumé', checked: 1 })
  assert.equal((await endpoint(list + '/items', { method: 'POST', cookie: otherCookie, body: { name: 'Sel' } })).status, 201)
  assert.equal((await rename('sel')).status, 409)
  const updated = await endpoint(itemPath, {
    method: 'PATCH', cookie: otherCookie, body: { name: 'Paprika doux', checked: false },
  })
  assert.equal(updated.status, 200)
  assert.deepEqual((await updated.json()).items[0], { ...items[0], name: 'Paprika doux', checked: 0 })
  assert.equal((await endpoint(itemPath, {
    method: 'PATCH', cookie: otherCookie, body: { checked: true },
  })).status, 200)
  const clearChecked = (cookie, query = '?checked=true') =>
    endpoint(list + '/items' + query, { method: 'DELETE', cookie })
  assert.equal((await clearChecked(userCookie)).status, 404)
  assert.equal((await clearChecked(otherCookie, '')).status, 400)
  const beforeClear = await endpoint(list, { cookie: otherCookie })
  assert.equal((await beforeClear.json()).items.length, 2)
  assert.equal((await clearChecked(otherCookie)).status, 204)
  assert.equal((await clearChecked(otherCookie)).status, 204)
  const afterClear = await endpoint(list, { cookie: otherCookie })
  assert.deepEqual((await afterClear.json()).items.map(({ name, checked }) => ({ name, checked })), [
    { name: 'Sel', checked: 0 },
  ])
  assert.equal((await endpoint(recipe, { method: 'DELETE', cookie: userCookie })).status, 204)
  assert.equal((await endpoint('ingredients/' + ingredientId, { method: 'DELETE', cookie: adminCookie })).status, 204)
  assert.equal((await endpoint(list, { method: 'DELETE', cookie: otherCookie })).status, 204)
})
