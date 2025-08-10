# BookMyTable

Application de réservation de restaurants développée avec React.js et Node.js.

## Technologies utilisées

- Frontend : React.js avec Material UI
- Backend : Node.js avec Express
- Base de données : MongoDB avec Mongoose
- Authentification : JWT

## Structure du projet

```
bookmytable/
├── client/          # Frontend React
└── server/          # Backend Node.js
```

## Installation

1. Cloner le repository :
```bash
git clone <repository-url>
cd bookmytable
```

2. Installer les dépendances du backend :
```bash
cd server
npm install
```

3. Installer les dépendances du frontend :
```bash
cd client
npm install
```

4. Configuration du backend :
Créer un fichier `.env` dans le dossier `server` avec le contenu suivant :
```
PORT=5001
MONGODB_URI=mongodb://localhost:27017/bookmytable
JWT_SECRET=your-secret-key-change-in-production
```

## Démarrage

1. Démarrer MongoDB localement

2. Démarrer le backend :
```bash
cd server
npm start
```

3. Démarrer le frontend :
```bash
cd client
npm start
```

L'application sera accessible à l'adresse : http://localhost:3000

## Fonctionnalités

### Client
- Consultation de la liste des restaurants
- Consultation des menus
- Réservation de table
- Gestion des réservations

### Restaurateur
- Gestion du restaurant (création, modification, suppression)
- Gestion du menu
- Gestion des créneaux horaires
- Consultation des réservations

## API Endpoints

### Utilisateurs
- POST /api/users/register - Inscription
- POST /api/users/login - Connexion
- GET /api/users/profile - Profil utilisateur

### Restaurants
- GET /api/restaurants - Liste des restaurants
- GET /api/restaurants/:id - Détails d'un restaurant
- POST /api/restaurants - Créer un restaurant
- PUT /api/restaurants/:id - Modifier un restaurant
- DELETE /api/restaurants/:id - Supprimer un restaurant
- GET /api/restaurants/:id/menu - Menu d'un restaurant
- POST /api/restaurants/:id/menu - Ajouter un plat au menu

### Réservations
- POST /api/reservations - Créer une réservation
- GET /api/reservations/my-reservations - Réservations d'un client
- GET /api/reservations/restaurant/:restaurantId - Réservations d'un restaurant
- PUT /api/reservations/:id/cancel - Annuler une réservation 