# Panier & Paprika

Projet de cours du groupe U. Application React et API Node.js pour gérer des recettes, des ingrédients et des listes de courses.
- Arthur : https://github.com/a3526SUDO
- Louka : https://github.com/loukadslv
- Yanis : https://github.com/8yanks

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

## Données de démonstration

Pour remplir la base locale avec des exemples, exécutez `npm run seed` depuis la racine du dépôt, puis lancez `npm run api` et `npm run dev` comme ci-dessus. La commande peut être relancée sans créer de doublons. Elle crée :

- un compte administrateur `admin@demo.test` avec le mot de passe `demo-admin-password` ;
- un compte utilisateur `user@demo.test` avec le mot de passe `demo-user-password` ;
- 18 ingrédients, 9 recettes classées en entrées, plats et desserts (dont une recette privée de l’utilisateur, invisible pour l’administrateur), une liste de courses et un favori.

Ces comptes de démonstration n’existent que dans la base locale de la personne qui lance la commande.

## Fonctionnalités

- **Recettes**. Créer, modifier et supprimer ses recettes personnelles, choisir leur visibilité et sélectionner leurs ingrédients. Le catalogue public est accessible sans compte.
- **Catégories et favoris**. Chaque recette peut être classée en entrée, plat ou dessert et filtrée par catégorie. Les comptes connectés ajoutent des recettes à leurs favoris avec l’étoile et peuvent n’afficher que celles-ci. Les favoris sont propres à chaque compte.
- **Que cuisiner ?**. On coche les ingrédients disponibles chez soi et l’application affiche les recettes réalisables, puis celles où il manque un ou deux ingrédients en indiquant lesquels.
- **Ingrédients**. Les comptes connectés peuvent consulter le catalogue. Le rôle Admin permet de créer, renommer et supprimer les ingrédients. Un ingrédient référencé par une recette est protégé contre la suppression.
- **Listes de courses**. Créer, renommer et supprimer ses listes privées, gérer leurs articles et importer les ingrédients d’une recette accessible. Les imports répétés évitent les doublons.
- **Composant réutilisable**. Le dialogue de confirmation sert à supprimer les recettes, les listes et les ingrédients.

## Vérifications

`npm test` couvre la session, les rôles, les restrictions de lecture et de modification entre comptes et l’import dans une liste. Les données privées restent réservées à leur propriétaire, y compris face à un autre compte Admin.

## Démonstration

La démonstration présente la gestion du catalogue par un administrateur, la création d’une recette privée, l’import des ingrédients dans une liste, les refus d’accès côté API et la réutilisation du dialogue de confirmation.

[Télécharger la vidéo de démonstration (MP4)](https://github.com/8yanks/t2-prDevWeb/releases/download/demo-v1/panier-et-paprika-demo.mp4)
