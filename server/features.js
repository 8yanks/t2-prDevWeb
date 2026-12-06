export function mountFeatures(app, db, currentUser) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS ingredients (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE);
    CREATE TABLE IF NOT EXISTS recipes (id INTEGER PRIMARY KEY, owner INTEGER NOT NULL REFERENCES users(id), title TEXT NOT NULL, instructions TEXT NOT NULL, public INTEGER NOT NULL CHECK(public IN (0,1)));
    CREATE TABLE IF NOT EXISTS recipe_ingredients (recipe INTEGER REFERENCES recipes(id) ON DELETE CASCADE, ingredient INTEGER REFERENCES ingredients(id) ON DELETE RESTRICT, PRIMARY KEY(recipe, ingredient));
    CREATE TABLE IF NOT EXISTS lists (id INTEGER PRIMARY KEY, owner INTEGER NOT NULL REFERENCES users(id), name TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS items (id INTEGER PRIMARY KEY, list INTEGER NOT NULL REFERENCES lists(id) ON DELETE CASCADE, name TEXT NOT NULL COLLATE NOCASE, checked INTEGER NOT NULL DEFAULT 0, UNIQUE(list, name));
    CREATE TABLE IF NOT EXISTS favorites (user INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, recipe INTEGER NOT NULL REFERENCES recipes(id) ON DELETE CASCADE, PRIMARY KEY(user, recipe));
  `)
  if (!db.prepare('PRAGMA table_info(recipes)').all().some(column => column.name === 'category')) {
    db.exec("ALTER TABLE recipes ADD COLUMN category TEXT CHECK(category IN ('Entrée', 'Plat', 'Dessert'))")
  }
  const categories = ['Entrée', 'Plat', 'Dessert']
  const all = (sql, ...args) => db.prepare(sql).all(...args)
  const get = (sql, ...args) => db.prepare(sql).get(...args)
  const run = (sql, ...args) => db.prepare(sql).run(...args)
  const error = (res, status, message) => res.status(status).json({ error: message })
  const missing = res => error(res, 404, 'Élément introuvable.')
  const invalid = res => error(res, 400, 'Vérifie les champs du formulaire.')
  function label(value, max = 100) {
    return typeof value === 'string' && value.trim().length <= max ? value.trim() : ''
  }
  function transaction(action) {
    db.exec('BEGIN')
    try {
      action()
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }

  function authenticated(req, res, next) {
    if (!req.user) return error(res, 401, 'Connexion requise.')
    next()
  }
  function admin(req, res, next) {
    if (req.user.role !== 'Admin') return error(res, 403, 'Action réservée aux administrateurs.')
    next()
  }
  function recipeData(recipe, user) {
    const { owner, ...data } = recipe
    const ingredients = all(
      `SELECT i.id, i.name
       FROM ingredients i
       JOIN recipe_ingredients ri ON i.id = ri.ingredient
       WHERE ri.recipe = ?
       ORDER BY i.name`,
      recipe.id,
    )
    const favorite = Boolean(user && get('SELECT 1 FROM favorites WHERE user = ? AND recipe = ?', user.id, recipe.id))
    return { ...data, public: Boolean(data.public), mine: owner === user?.id, favorite, ingredients }
  }

  app.use(['/api/recipes', '/api/ingredients', '/api/shopping-lists'], (req, res, next) => {
    req.user = currentUser(req)
    res.set('Cache-Control', 'no-store')
    next()
  })
  app.get('/api/recipes', (req, res) => {
    const rows = all('SELECT * FROM recipes WHERE public = 1 OR owner = ? ORDER BY id DESC', req.user?.id ?? null)
    res.json(rows.map(row => recipeData(row, req.user)))
  })
  app.get('/api/recipes/:id', (req, res) => {
    const recipe = get('SELECT * FROM recipes WHERE id = ? AND (public = 1 OR owner = ?)', req.params.id, req.user?.id ?? null)
    if (!recipe) return missing(res)
    res.json(recipeData(recipe, req.user))
  })
  function saveRecipe(req, res) {
    const { title, instructions, public: shared, ingredientIds, category = null } = req.body ?? {}
    const cleanTitle = label(title)
    const cleanInstructions = label(instructions, 5000)
    if (category !== null && !categories.includes(category)) return invalid(res)
    if (!cleanTitle || !cleanInstructions || typeof shared !== 'boolean' || !Array.isArray(ingredientIds)
      || ingredientIds.length > 100 || ingredientIds.some(id => !Number.isSafeInteger(id))) return invalid(res)
    const ids = [...new Set(ingredientIds)]
    if (ids.some(id => !get('SELECT id FROM ingredients WHERE id = ?', id))) return invalid(res)
    let id = req.params.id
    if (id && !get('SELECT id FROM recipes WHERE id = ? AND owner = ?', id, req.user.id)) return missing(res)
    transaction(() => {
      if (id) run('UPDATE recipes SET title = ?, instructions = ?, public = ?, category = ? WHERE id = ?', cleanTitle, cleanInstructions, Number(shared), category, id)
      else id = run('INSERT INTO recipes(owner,title,instructions,public,category) VALUES (?,?,?,?,?)', req.user.id, cleanTitle, cleanInstructions, Number(shared), category).lastInsertRowid
      run('DELETE FROM recipe_ingredients WHERE recipe = ?', id)
      for (const ingredient of ids) run('INSERT INTO recipe_ingredients VALUES (?,?)', id, ingredient)
    })
    res.status(req.params.id ? 200 : 201).json(recipeData(get('SELECT * FROM recipes WHERE id = ?', id), req.user))
  }
  app.post('/api/recipes', authenticated, saveRecipe)
  app.put('/api/recipes/:id', authenticated, saveRecipe)
  app.delete('/api/recipes/:id', authenticated, (req, res) => {
    if (!run('DELETE FROM recipes WHERE id = ? AND owner = ?', req.params.id, req.user.id).changes) return missing(res)
    res.status(204).end()
  })
  app.use('/api/recipes/:id/favorite', authenticated, (req, res, next) => {
    if (!get('SELECT id FROM recipes WHERE id = ? AND (public = 1 OR owner = ?)', req.params.id, req.user.id)) return missing(res)
    next()
  })
  app.put('/api/recipes/:id/favorite', (req, res) => {
    run('INSERT INTO favorites(user, recipe) VALUES (?, ?) ON CONFLICT DO NOTHING', req.user.id, req.params.id)
    res.status(204).end()
  })
  app.delete('/api/recipes/:id/favorite', (req, res) => {
    run('DELETE FROM favorites WHERE user = ? AND recipe = ?', req.user.id, req.params.id)
    res.status(204).end()
  })

  app.use('/api/ingredients', authenticated)
  app.get('/api/ingredients', (req, res) => {
    const { q = '' } = req.query
    if (typeof q !== 'string' || q.length > 100) return invalid(res)
    const search = q.trim().toLocaleLowerCase('fr')
    const ingredients = all('SELECT * FROM ingredients ORDER BY name')
    res.json(search ? ingredients.filter(({ name }) => name.toLocaleLowerCase('fr').includes(search)) : ingredients)
  })
  function saveIngredient(req, res) {
    const name = label(req.body?.name)
    if (!name) return invalid(res)
    const id = req.params.id
    if (get('SELECT id FROM ingredients WHERE name = ? AND id IS NOT ?', name, id ? Number(id) : null)) {
      return error(res, 409, 'Cet ingrédient existe déjà.')
    }
    if (id && !run('UPDATE ingredients SET name = ? WHERE id = ?', name, id).changes) return missing(res)
    const savedId = id || run('INSERT INTO ingredients(name) VALUES (?)', name).lastInsertRowid
    res.status(id ? 200 : 201).json(get('SELECT * FROM ingredients WHERE id = ?', savedId))
  }
  app.post('/api/ingredients', admin, saveIngredient)
  app.put('/api/ingredients/:id', admin, saveIngredient)
  app.delete('/api/ingredients/:id', admin, (req, res) => {
    if (get('SELECT 1 FROM recipe_ingredients WHERE ingredient = ?', req.params.id)) {
      return error(res, 409, 'Cet ingrédient est utilisé dans une recette.')
    }
    if (!run('DELETE FROM ingredients WHERE id = ?', req.params.id).changes) return missing(res)
    res.status(204).end()
  })

  function listData(list) {
    return { id: list.id, name: list.name, items: all('SELECT id, name, checked FROM items WHERE list = ? ORDER BY id', list.id) }
  }
  app.use('/api/shopping-lists', authenticated)
  app.get('/api/shopping-lists', (req, res) => res.json(all('SELECT id, name FROM lists WHERE owner = ? ORDER BY id DESC', req.user.id).map(listData)))
  app.post('/api/shopping-lists', (req, res) => {
    const name = label(req.body?.name)
    if (!name) return invalid(res)
    const id = run('INSERT INTO lists(owner,name) VALUES (?,?)', req.user.id, name).lastInsertRowid
    res.status(201).json(listData({ id, name }))
  })
  app.use('/api/shopping-lists/:id', (req, res, next) => {
    req.list = get('SELECT id, name FROM lists WHERE id = ? AND owner = ?', req.params.id, req.user.id)
    if (!req.list) return missing(res)
    next()
  })
  app.get('/api/shopping-lists/:id', (req, res) => res.json(listData(req.list)))
  app.put('/api/shopping-lists/:id', (req, res) => {
    const name = label(req.body?.name)
    if (!name) return invalid(res)
    run('UPDATE lists SET name = ? WHERE id = ?', name, req.list.id)
    res.json(listData({ ...req.list, name }))
  })
  app.delete('/api/shopping-lists/:id', (req, res) => {
    run('DELETE FROM lists WHERE id = ?', req.list.id)
    res.status(204).end()
  })
  app.post('/api/shopping-lists/:id/items', (req, res) => {
    const name = label(req.body?.name)
    if (!name) return invalid(res)
    if (!run('INSERT INTO items(list,name) VALUES (?,?) ON CONFLICT(list,name) DO NOTHING', req.list.id, name).changes) {
      return error(res, 409, 'Cet article figure déjà dans la liste.')
    }
    res.status(201).json(listData(req.list))
  })
  app.patch('/api/shopping-lists/:id/items/:item', (req, res) => {
    const { checked, name: newName } = req.body ?? {}
    const name = newName === undefined ? null : label(newName)
    if (name === '' || (checked !== undefined && typeof checked !== 'boolean')) return invalid(res)
    if (name === null && checked === undefined) return invalid(res)

    const item = get('SELECT id FROM items WHERE id = ? AND list = ?', req.params.item, req.list.id)
    if (!item) return missing(res)
    if (name !== null && get(
      'SELECT 1 FROM items WHERE list = ? AND name = ? AND id <> ?', req.list.id, name, item.id,
    )) {
      return error(res, 409, 'Cet article figure déjà dans la liste.')
    }

    // Les champs omis gardent leur valeur. Les deux champs sont écrits ensemble.
    run(
      'UPDATE items SET name = COALESCE(?, name), checked = COALESCE(?, checked) WHERE id = ? AND list = ?',
      name, checked === undefined ? null : Number(checked), item.id, req.list.id,
    )
    res.json(listData(req.list))
  })
  app.delete('/api/shopping-lists/:id/items', (req, res) => {
    if (req.query.checked !== 'true') return invalid(res)
    run('DELETE FROM items WHERE list = ? AND checked = 1', req.list.id)
    res.status(204).end()
  })
  app.delete('/api/shopping-lists/:id/items/:item', (req, res) => {
    if (!run('DELETE FROM items WHERE id = ? AND list = ?', req.params.item, req.list.id).changes) return missing(res)
    res.status(204).end()
  })
  app.post('/api/shopping-lists/:id/imports', (req, res) => {
    const recipeId = req.body?.recipeId
    if (!Number.isSafeInteger(recipeId)) return invalid(res)
    if (!get('SELECT id FROM recipes WHERE id = ? AND (public = 1 OR owner = ?)', recipeId, req.user.id)) return missing(res)
    run(`
      INSERT INTO items(list,name)
      SELECT ?, i.name FROM ingredients i JOIN recipe_ingredients ri ON i.id = ri.ingredient
      WHERE ri.recipe = ? ON CONFLICT(list,name) DO NOTHING
    `, req.list.id, recipeId)
    res.json(listData(req.list))
  })
}
