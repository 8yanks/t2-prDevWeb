import { spawn } from 'node:child_process'
import { once } from 'node:events'

const admin = { email: 'admin@demo.test', password: 'demo-admin-password' }
const user = { email: 'user@demo.test', password: 'demo-user-password' }

const ingredients = [
  'Farine', 'Oeufs', 'Sucre', 'Lait', 'Beurre', 'Pommes', 'Tomates', 'Mozzarella', 'Basilic',
  "Huile d'olive", 'Pâtes', 'Ail', 'Oignon', 'Riz', 'Poulet', 'Paprika', 'Sel', 'Poivre',
]

const recipes = [
  { owner: user, title: 'Crêpes', category: 'Dessert', public: true,
    instructions: 'Mélanger la farine, les oeufs, le sucre et le lait.\nAjouter le beurre fondu.\nCuire à la poêle.',
    ingredients: ['Farine', 'Oeufs', 'Lait', 'Sucre', 'Beurre'] },
  { owner: user, title: 'Tarte aux pommes', category: 'Dessert', public: true,
    instructions: 'Préparer une pâte avec la farine, le beurre et un oeuf.\nAjouter les pommes et le sucre.\nCuire 35 min à 180 °C.',
    ingredients: ['Farine', 'Beurre', 'Sucre', 'Pommes', 'Oeufs'] },
  { owner: user, title: 'Riz au poulet et paprika', category: 'Plat', public: false,
    instructions: 'Faire revenir l’oignon et le poulet.\nAjouter le riz, le paprika et de l’eau.\nCuire 20 min.',
    ingredients: ['Riz', 'Poulet', 'Paprika', 'Oignon', 'Sel'] },
  { owner: user, title: 'Soupe à l’oignon', category: 'Entrée', public: true,
    instructions: 'Faire fondre les oignons dans le beurre.\nAjouter la farine puis de l’eau.\nCuire 30 min.',
    ingredients: ['Oignon', 'Beurre', 'Farine', 'Sel', 'Poivre'] },
  { owner: admin, title: 'Salade caprese', category: 'Entrée', public: true,
    instructions: 'Couper les tomates et la mozzarella.\nAjouter le basilic et l’huile d’olive.',
    ingredients: ['Tomates', 'Mozzarella', 'Basilic', "Huile d'olive"] },
  { owner: admin, title: 'Pâtes à l’ail', category: 'Plat', public: true,
    instructions: 'Cuire les pâtes.\nFaire dorer l’ail dans l’huile d’olive.\nMélanger, saler et poivrer.',
    ingredients: ['Pâtes', 'Ail', "Huile d'olive", 'Sel', 'Poivre'] },
  { owner: user, title: 'Omelette', category: 'Plat', public: true,
    instructions: 'Battre les oeufs avec un peu de lait, du sel et du poivre.\nCuire dans le beurre à feu moyen.',
    ingredients: ['Oeufs', 'Lait', 'Beurre', 'Sel', 'Poivre'] },
  { owner: admin, title: 'Pâtes à la tomate', category: 'Plat', public: true,
    instructions: 'Cuire les pâtes.\nFaire revenir l’ail et les tomates dans l’huile d’olive.\nAjouter le basilic et mélanger.',
    ingredients: ['Pâtes', 'Tomates', 'Ail', "Huile d'olive", 'Basilic', 'Sel'] },
  { owner: user, title: 'Riz au lait', category: 'Dessert', public: true,
    instructions: 'Cuire le riz dans le lait à feu doux pendant 35 min.\nAjouter le sucre en fin de cuisson.',
    ingredients: ['Riz', 'Lait', 'Sucre'] },
]

const server = spawn(process.execPath, ['server/index.js'], {
  env: { ...process.env, PORT: '0', ADMIN_EMAIL: admin.email, ADMIN_PASSWORD: admin.password },
  stdio: ['ignore', 'pipe', 'inherit'],
})

try {
  const [output] = await Promise.race([
    once(server.stdout, 'data'),
    once(server, 'exit').then(([code]) => { throw new Error('API arrêtée avec le code ' + code) }),
  ])
  const base = 'http://127.0.0.1:' + output.toString().match(/\d+/)[0] + '/api/'

  async function api(path, { method = 'GET', body, cookie, allow = [] } = {}) {
    const response = await fetch(base + path, {
      method,
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) },
      body: body && JSON.stringify(body),
    })
    if (!response.ok && !allow.includes(response.status)) {
      const data = await response.json().catch(() => ({}))
      throw new Error(`${method} ${path} : ${response.status} ${data.error ?? ''}`)
    }
    return response
  }
  const session = response => response.headers.get('set-cookie').split(';')[0]

  admin.cookie = session(await api('auth/login', { method: 'POST', body: admin }))
  const registered = await api('auth/register', { method: 'POST', body: user, allow: [409] })
  user.cookie = session(registered.ok ? registered : await api('auth/login', { method: 'POST', body: user }))

  for (const name of ingredients) {
    await api('ingredients', { method: 'POST', cookie: admin.cookie, body: { name }, allow: [409] })
  }
  const catalog = await (await api('ingredients', { cookie: admin.cookie })).json()
  const idOf = name => catalog.find(ingredient => ingredient.name.toLowerCase() === name.toLowerCase()).id

  let created = 0
  for (const { owner, ingredients: names, ...recipe } of recipes) {
    const mine = (await (await api('recipes', { cookie: owner.cookie })).json()).filter(existing => existing.mine)
    if (mine.some(existing => existing.title === recipe.title)) continue
    await api('recipes', { method: 'POST', cookie: owner.cookie, body: { ...recipe, ingredientIds: names.map(idOf) } })
    created++
  }

  const lists = await (await api('shopping-lists', { cookie: user.cookie })).json()
  if (!lists.some(list => list.name === 'Courses de la semaine')) {
    const list = await (await api('shopping-lists', { method: 'POST', cookie: user.cookie, body: { name: 'Courses de la semaine' } })).json()
    const all = await (await api('recipes', { cookie: user.cookie })).json()
    const crepes = all.find(recipe => recipe.title === 'Crêpes')
    const filled = await (await api(`shopping-lists/${list.id}/imports`, { method: 'POST', cookie: user.cookie, body: { recipeId: crepes.id } })).json()
    await api(`shopping-lists/${list.id}/items/${filled.items[0].id}`, { method: 'PATCH', cookie: user.cookie, body: { checked: true } })
  }

  const visible = await (await api('recipes', { cookie: user.cookie })).json()
  const salad = visible.find(recipe => recipe.title === 'Salade caprese')
  await api(`recipes/${salad.id}/favorite`, { method: 'PUT', cookie: user.cookie })

  console.log(`Données de démonstration prêtes (${created} recette${created > 1 ? 's' : ''} ajoutée${created > 1 ? 's' : ''}).`)
  console.log(`  Admin       : ${admin.email} / ${admin.password}`)
  console.log(`  Utilisateur : ${user.email} / ${user.password}`)
} catch (error) {
  console.error('Échec du seed : ' + error.message)
  process.exitCode = 1
} finally {
  server.kill()
}