# Panier & Paprika

Projet de cours du groupe U. Application React et API Node.js pour gérer des recettes, des ingrédients et des listes de courses.

## Lancement local

Prérequis : Node.js 24 ou supérieur et npm. Depuis la racine du dépôt :

```sh
npm ci
npm run api
```

Dans un deuxième terminal, lancez `npm run dev` puis ouvrez http://localhost:5173. Les requêtes à l’API passent par le proxy Vite. Les comptes et les sessions sont stockés dans `data/pantry.sqlite`. Créez un compte utilisateur depuis l’interface.

Pour créer un compte administrateur local, définissez ces variables dans le terminal de l’API avant son premier démarrage avec cette adresse. Remplacez la valeur du mot de passe par votre propre valeur.

```powershell
$env:ADMIN_EMAIL = 'admin@example.test'
$env:ADMIN_PASSWORD = 'remplacer-par-un-mot-de-passe'
npm run api
```

Dans un shell POSIX, utilisez `export ADMIN_EMAIL='admin@example.test'` et `export ADMIN_PASSWORD='remplacer-par-un-mot-de-passe'`, puis lancez `npm run api`. Le mot de passe initial est enregistré lors de la création du compte. Les inscriptions depuis l’interface créent des comptes avec le rôle User.

Pour servir le front compilé et l’API ensemble, exécutez `npm run build` puis `npm start`. Ouvrez http://127.0.0.1:3001. Exécutez `npm test` pour vérifier les parcours d’authentification.

## Avancement et lots

1. **Recettes et comptes**. Authentification et rôles disponibles. À ajouter : catalogue public, gestion des recettes personnelles et visibilité publique ou privée, avec contrôle du propriétaire sur `/api/recipes`.
2. **Ingrédients**. Ajouter `/api/ingredients`, le sélecteur dans le formulaire de recette et la gestion du catalogue dans l’espace administrateur. Les comptes connectés lisent le catalogue, les administrateurs peuvent le modifier.
3. **Listes de courses**. Ajouter `/api/shopping-lists` et ses articles, importer les ingrédients d’une recette accessible et permettre de cocher les articles. Les listes sont privées et réservées à leur propriétaire. Réutiliser la même modale de confirmation pour supprimer une recette et une liste.

Chaque membre contribue aux deux couches de son lot et signe ses propres commits.

## Démonstration

Le lien public sera ajouté après l’enregistrement. La vidéo présentera les parcours User et Admin, les restrictions d’accès et la réutilisation de la modale.
