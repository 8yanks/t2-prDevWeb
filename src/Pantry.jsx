import React, { useEffect, useRef, useState } from 'react'

async function request(path, method = 'GET', body) {
  const response = await fetch('/api/' + path, {
    method,
    ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
  })
  if (response.status === 204) return
  const data = await response.json()
  if (!response.ok) throw new Error(data.error)
  return data
}

function ConfirmDialog({ message, onCancel, onConfirm, busy }) {
  const dialog = useRef(null)
  useEffect(() => { dialog.current.showModal() }, [])
  return <dialog ref={dialog} aria-labelledby="delete-title" onCancel={event => {
    event.preventDefault()
    if (!busy) onCancel()
  }}>
    <h2 id="delete-title">Confirmer la suppression</h2>
    <p>{message}</p>
    <div className="actions">
      <button autoFocus type="button" className="secondary" onClick={onCancel} disabled={busy}>Annuler</button>
      <button type="button" onClick={onConfirm} disabled={busy}>Supprimer</button>
    </div>
  </dialog>
}

function NameForm({ name = '', label, action, disabled, onSubmit }) {
  return <form onSubmit={async event => {
    event.preventDefault()
    const form = event.currentTarget
    if (await onSubmit(new FormData(form).get('name')) && !name) form.reset()
  }}>
    <label>{label}<input name="name" defaultValue={name} required maxLength={100} /></label>
    <button disabled={disabled}>{action}</button>
  </form>
}

function IngredientPicker({ catalog, initial = [] }) {
  const [selected, setSelected] = useState(() => new Set(initial.map(ingredient => ingredient.id)))
  const [query, setQuery] = useState('')
  const [results, setResults] = useState(catalog)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    const timer = setTimeout(() => {
      request('ingredients?q=' + encodeURIComponent(query.trim())).then(list => {
        if (!active) return
        setResults(list)
        setError('')
      }).catch(error => { if (active) setError(error.message) })
    }, 200)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [query])

  function toggle(id, checked) {
    setSelected(previous => {
      const next = new Set(previous)
      if (checked) next.add(id)
      else next.delete(id)
      return next
    })
  }

  const visibleIds = new Set(results.map(ingredient => ingredient.id))
  const hiddenCount = [...selected].filter(id => !visibleIds.has(id)).length
  return <fieldset>
    <legend>Ingrédients</legend>
    {/* Submit the full selection even when the search hides some checkboxes. */}
    {[...selected].map(id => <input key={id} type="hidden" name="ingredients" value={id} />)}
    {catalog.length === 0 ? <p>Le catalogue est vide.</p> : <>
      <label>Rechercher un ingrédient<input type="search" value={query} maxLength={100}
        onChange={event => setQuery(event.target.value)}
        onKeyDown={event => { if (event.key === 'Enter') event.preventDefault() }} /></label>
      {error && <p role="alert" className="error">{error}</p>}
      {results.length === 0 && <p>Aucun ingrédient ne correspond à la recherche.</p>}
      {results.map(ingredient => <label className="check" key={ingredient.id}>
        <input type="checkbox" checked={selected.has(ingredient.id)}
          onChange={event => toggle(ingredient.id, event.target.checked)} />
        {ingredient.name}
      </label>)}
      {hiddenCount > 0 && <small>{hiddenCount} ingrédient{hiddenCount > 1 ? 's' : ''} coché{hiddenCount > 1 ? 's' : ''} masqué{hiddenCount > 1 ? 's' : ''} par la recherche.</small>}
    </>}
  </fieldset>
}

const categories = ['Entrée', 'Plat', 'Dessert']

function CookTab({ recipes, onShow }) {
  const [owned, setOwned] = useState(() => new Set())
  const choices = [...new Map(recipes.flatMap(recipe => recipe.ingredients)
    .map(ingredient => [ingredient.id, ingredient])).values()]
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'))
  const matches = recipes.filter(recipe => recipe.ingredients.length > 0).map(recipe => ({
    recipe, missing: recipe.ingredients.filter(ingredient => !owned.has(ingredient.id)),
  }))
  const ready = matches.filter(match => match.missing.length === 0)
  const almost = matches.filter(match => match.missing.length > 0 && match.missing.length <= 2)
    .sort((a, b) => a.missing.length - b.missing.length)

  function toggle(id, checked) {
    setOwned(previous => {
      const next = new Set(previous)
      if (checked) next.add(id)
      else next.delete(id)
      return next
    })
  }

  const card = ({ recipe, missing }) => <article className="entry" key={recipe.id}>
    <h3>{recipe.title} {recipe.category && <small className="tag">{recipe.category}</small>}</h3>
    {missing.length > 0 && <p>Il manque : {missing.map(ingredient => ingredient.name).join(', ')}</p>}
    <button type="button" className="secondary" onClick={() => onShow(recipe.title)}>Voir la recette</button>
  </article>

  return <>
    <h2>Que cuisiner ?</h2>
    {choices.length === 0 ? <p>Aucune recette n’a encore d’ingrédients.</p> : <>
      <fieldset>
        <legend>Coche les ingrédients que tu as chez toi</legend>
        {choices.map(ingredient => <label className="check" key={ingredient.id}>
          <input type="checkbox" checked={owned.has(ingredient.id)}
            onChange={event => toggle(ingredient.id, event.target.checked)} />
          {ingredient.name}
        </label>)}
      </fieldset>
      {owned.size > 0 && <button type="button" className="secondary" onClick={() => setOwned(new Set())}>Tout décocher</button>}
      <h3>Réalisables maintenant ({ready.length})</h3>
      {ready.length === 0 ? <p>Aucune recette réalisable avec ces ingrédients.</p> : ready.map(card)}
      <h3>Il manque 1 ou 2 ingrédients ({almost.length})</h3>
      {almost.length === 0 ? <p>Aucune recette proche.</p> : almost.map(card)}
    </>}
  </>
}

export default function Pantry({ user }) {
  const [tab, setTab] = useState('recipes')
  const [recipeQuery, setRecipeQuery] = useState('')  
  const [categoryFilter, setCategoryFilter] = useState('')
  const [data, setData] = useState(null)
  const [editing, setEditing] = useState(null)
  const [confirmation, setConfirmation] = useState(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function load() {
    const [recipes, ingredients, lists] = await Promise.all([
      request('recipes'), user ? request('ingredients') : [], user ? request('shopping-lists') : [],
    ])
    return { recipes, ingredients, lists }
  }

  useEffect(() => {
    let active = true
    load().then(result => { if (active) setData(result) }).catch(error => {
      if (active) setError(error.message)
    })
    return () => { active = false }
  }, [])

  function navigate(next) {
    setTab(next)
    setEditing(null)
    setError('')
    setMessage('')
  }

  async function mutate(path, method, body, notice = 'Enregistré.') {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await request(path, method, body)
      setEditing(null)
      setConfirmation(null)
      try {
        setData(await load())
      } catch {
        setError('Modification enregistrée. Recharge la page pour actualiser les données.')
        return true
      }
      setMessage(notice)
      return true
    } catch (error) {
      setConfirmation(null)
      setError(error.message)
      return false
    } finally {
      setBusy(false)
    }
  }

  const remove = (name, path) => setConfirmation({ message: `Supprimer « ${name} » ?`, path })
  const { recipes, ingredients, lists } = data ?? { recipes: [], ingredients: [], lists: [] }
  const favoritesOnly = tab === 'favorites'
  const query = recipeQuery.trim().toLocaleLowerCase('fr')
  const visibleRecipes = recipes.filter(recipe => recipe.title.toLocaleLowerCase('fr').includes(query)
    && (!categoryFilter || recipe.category === categoryFilter)
    && (!favoritesOnly || recipe.favorite))

  return <section aria-label="Recettes et listes">
    <nav className="actions" aria-label="Navigation">
      <button aria-pressed={tab === 'recipes'} onClick={() => navigate('recipes')} disabled={busy}>Recettes</button>      
      <button aria-pressed={tab === 'cook'} onClick={() => navigate('cook')} disabled={busy}>Que cuisiner ?</button>
      {user && <button aria-pressed={tab === 'favorites'} onClick={() => navigate('favorites')} disabled={busy}>★ Mes favoris</button>}
      {user && <button aria-pressed={tab === 'lists'} onClick={() => navigate('lists')} disabled={busy}>Mes listes</button>}
      {user?.role === 'Admin' && <button aria-pressed={tab === 'ingredients'} onClick={() => navigate('ingredients')} disabled={busy}>Ingrédients</button>}
    </nav>
    {error && <p role="alert" className="error">{error}</p>}
    {message && <p role="status">{message}</p>}
    {!data && !error && <p role="status">Chargement…</p>}
    {data && (tab === 'recipes' || favoritesOnly) && <>
      <div className="section-head">
        <h2>{favoritesOnly ? 'Mes favoris' : 'Recettes'}</h2>
        {user && !editing && <button onClick={() => setEditing({ kind: 'recipe' })} disabled={busy}>+ Nouvelle recette</button>}
      </div>
      <label>Rechercher une recette
        <input type="search" value={recipeQuery} onChange={event => setRecipeQuery(event.target.value)} />
      </label>      
      <div className="actions filters" aria-label="Filtrer les recettes">
        {['', ...categories].map(category => <button type="button" key={category} aria-pressed={categoryFilter === category}
          onClick={() => setCategoryFilter(category)}>{category ? category + 's' : 'Toutes'}</button>)}
      </div>
      {editing?.kind === 'recipe' && <form className="entry" key={editing.id ?? 'new'} onSubmit={event => {
        event.preventDefault()
        const fields = new FormData(event.currentTarget)
        mutate(editing.id ? 'recipes/' + editing.id : 'recipes', editing.id ? 'PUT' : 'POST', {
          title: fields.get('title'), instructions: fields.get('instructions'), public: fields.has('public'),
          category: fields.get('category') || null,
          ingredientIds: fields.getAll('ingredients').map(Number),
        })
      }}>
        <label>Titre<input name="title" required maxLength={100} defaultValue={editing.title} /></label>
        <label>Catégorie<select name="category" defaultValue={editing.category ?? ''}>
          <option value="">Aucune</option>
          {categories.map(category => <option key={category}>{category}</option>)}
        </select></label>
        <label>Préparation<textarea name="instructions" required maxLength={5000} defaultValue={editing.instructions} /></label>
        <label className="check"><input name="public" type="checkbox" defaultChecked={editing.public} />Recette publique</label>
        <IngredientPicker catalog={ingredients} initial={editing.ingredients} />
        <div className="actions">
          <button disabled={busy}>Enregistrer</button>
          <button type="button" className="secondary" disabled={busy} onClick={() => setEditing(null)}>Annuler</button>
        </div>
      </form>}
      {!recipes.length && <p>Aucune recette disponible.</p>}
      {favoritesOnly && !recipes.some(recipe => recipe.favorite)
        ? <p role="status">Tu n’as pas encore de favori. Clique sur ☆ à côté d’une recette pour l’ajouter.</p>
        : recipes.length > 0 && visibleRecipes.length === 0 && <p role="status">Aucune recette ne correspond à la recherche.</p>}
      <div className="recipe-grid">
      {visibleRecipes.map(recipe => <article className="entry" key={recipe.id}>
        <h3>{recipe.title} {recipe.category && <small className="tag">{recipe.category}</small>}
          {user && <button type="button" className="favorite" disabled={busy} aria-pressed={recipe.favorite}
            aria-label={(recipe.favorite ? 'Retirer des favoris : ' : 'Ajouter aux favoris : ') + recipe.title}
            onClick={() => mutate('recipes/' + recipe.id + '/favorite', recipe.favorite ? 'DELETE' : 'PUT', undefined,
              recipe.favorite ? 'Retiré des favoris.' : 'Ajouté aux favoris.')}>{recipe.favorite ? '★' : '☆'}</button>}
        </h3>
        {recipe.mine && <small>{recipe.public ? 'Publique' : 'Privée'}</small>}
        <p className="instructions">{recipe.instructions}</p>
        {recipe.ingredients.length > 0 && <p>{recipe.ingredients.map(ingredient => ingredient.name).join(', ')}</p>}
        {recipe.mine && <div className="actions">
          <button disabled={busy} onClick={() => setEditing({ ...recipe, kind: 'recipe' })}>Modifier</button>
          <button disabled={busy} onClick={() => remove(recipe.title, 'recipes/' + recipe.id)}>Supprimer</button>
        </div>}
        {user && recipe.ingredients.length > 0 && (lists.length ? <form className="import" onSubmit={event => {
          event.preventDefault()
          const id = new FormData(event.currentTarget).get('list')
          mutate('shopping-lists/' + id + '/imports', 'POST', { recipeId: recipe.id }, 'Ingrédients ajoutés.')
        }}>
          <label>Liste de destination<select name="list">{lists.map(list => <option key={list.id} value={list.id}>{list.name}</option>)}</select></label>
          <button disabled={busy}>Ajouter les ingrédients</button>
        </form> : <button className="secondary" disabled={busy} onClick={() => navigate('lists')}>Créer une liste de courses</button>)}
      </article>)}
      </div>
    </>}
    {data && tab === 'cook' && <CookTab recipes={recipes} onShow={title => {
      navigate('recipes')
      setCategoryFilter('')
      setRecipeQuery(title)
    }} />}
    {data && tab === 'ingredients' && <>
      <h2>Catalogue d’ingrédients</h2>
      <NameForm label="Nouvel ingrédient" action="Ajouter" disabled={busy}
        onSubmit={name => mutate('ingredients', 'POST', { name })} />
      {ingredients.map(ingredient => <article className="entry" key={ingredient.id}>
        {editing?.id === ingredient.id ? <NameForm name={ingredient.name} label="Nom" action="Enregistrer" disabled={busy}
          onSubmit={name => mutate('ingredients/' + ingredient.id, 'PUT', { name })} /> : <h3>{ingredient.name}</h3>}
        <div className="actions">
          <button disabled={busy} onClick={() => setEditing(editing?.id === ingredient.id ? null : ingredient)}>
            {editing?.id === ingredient.id ? 'Annuler' : 'Modifier'}
          </button>
          <button disabled={busy} onClick={() => remove(ingredient.name, 'ingredients/' + ingredient.id)}>Supprimer</button>
        </div>
      </article>)}
    </>}
    {data && tab === 'lists' && <>
      <h2>Mes listes de courses</h2>
      <NameForm label="Nouvelle liste" action="Créer la liste" disabled={busy}
        onSubmit={name => mutate('shopping-lists', 'POST', { name })} />
      {lists.map(list => {
        const path = 'shopping-lists/' + list.id
        const checkedCount = list.items.filter(item => item.checked).length
        return <article className="entry" key={list.id}>
          <h3>{list.name} <small>({checkedCount} / {list.items.length} articles cochés)</small></h3>
          {editing?.id === list.id && <NameForm name={list.name} label="Nouveau nom" action="Enregistrer" disabled={busy}
            onSubmit={name => mutate(path, 'PUT', { name })} />}
          <div className="actions">
            <button disabled={busy} onClick={() => setEditing(editing?.id === list.id ? null : list)}>
              {editing?.id === list.id ? 'Annuler' : 'Renommer'}
            </button>
            <button disabled={busy} onClick={() => remove(list.name, path)}>Supprimer la liste</button>
          </div>
          <ul className="items">
            {list.items.map(item => {
              const itemPath = path + '/items/' + item.id
              const isRenaming = editing?.item === item.id
              const renameLabel = isRenaming ? 'Annuler le renommage de ' : 'Renommer '

              return <li key={item.id}>
                {isRenaming ? (
                  <NameForm name={item.name} label="Nouveau nom" action="Enregistrer" disabled={busy}
                    onSubmit={name => mutate(itemPath, 'PATCH', { name })} />
                ) : (
                  <label className="check">
                    <input type="checkbox" checked={Boolean(item.checked)} disabled={busy}
                      onChange={event => mutate(itemPath, 'PATCH', { checked: event.target.checked })} />
                    {item.name}
                  </label>
                )}
                <button disabled={busy} aria-label={renameLabel + item.name}
                  onClick={() => setEditing(isRenaming ? null : { item: item.id })}>
                  {isRenaming ? 'Annuler' : 'Renommer'}
                </button>
                <button disabled={busy} aria-label={'Retirer ' + item.name}
                  onClick={() => mutate(itemPath, 'DELETE')}>Retirer</button>
              </li>
            })}
          </ul>
          <NameForm label="Nouvel article" action="Ajouter" disabled={busy}
            onSubmit={name => mutate(path + '/items', 'POST', { name })} />
          <button type="button" className="secondary" disabled={busy || checkedCount === 0}
            onClick={() => setConfirmation({
              path: path + '/items?checked=true',
              message: `Retirer les articles cochés de « ${list.name} » ?`,
              notice: 'Articles cochés retirés.',
            })}>Retirer les articles cochés</button>
        </article>
      })}
    </>}
    {confirmation && <ConfirmDialog message={confirmation.message} busy={busy} onCancel={() => setConfirmation(null)}
      onConfirm={() => mutate(confirmation.path, 'DELETE', undefined, confirmation.notice ?? 'Élément supprimé.')} />}
  </section>
}
