# Configuration des Emails - BookMyTable

## Vue d'ensemble

Le système d'email de BookMyTable envoie automatiquement des emails dans les cas suivants :
- **Nouveaux employés** : Email de bienvenue avec informations de connexion
- **Réservations** : Confirmations de réservation
- **Commandes** : Confirmations de commande et reçus
- **Vérification** : Codes de vérification d'email

## Configuration requise

### Variables d'environnement (.env)

```env
# Configuration Email (Gmail recommandé)
EMAIL_USER=votre-email@gmail.com
EMAIL_PASSWORD=votre-mot-de-passe-application

# URL du client (pour les liens dans les emails)
CLIENT_URL=http://localhost:3000
```

### Configuration Gmail

1. **Activer l'authentification à 2 facteurs** sur votre compte Gmail
2. **Générer un mot de passe d'application** :
   - Aller dans les paramètres Google Account
   - Sécurité → Authentification à 2 facteurs
   - Mots de passe d'application
   - Sélectionner "Autre" et nommer "BookMyTable"
   - Utiliser le mot de passe généré dans `EMAIL_PASSWORD`

## Fonctionnalité : Email de bienvenue employé

### Déclenchement
L'email est envoyé automatiquement quand un restaurateur crée un nouveau compte employé.

### Contenu de l'email
- **Informations de connexion** : Email et mot de passe
- **Détails du poste** : Position et salaire horaire
- **Informations du restaurant** : Nom, adresse, téléphone, email
- **Instructions** : Étapes pour se connecter et changer le mot de passe
- **Lien direct** : Bouton pour se connecter immédiatement

### Sécurité
- Le mot de passe est envoyé en clair dans l'email (une seule fois)
- L'employé est encouragé à changer son mot de passe lors de la première connexion
- L'email contient un avertissement de sécurité

## Test de la fonctionnalité

1. **Configurer les variables d'environnement**
2. **Créer un employé** via l'interface restaurateur
3. **Vérifier la console** pour les logs d'envoi d'email
4. **Vérifier la boîte email** de l'employé

## Dépannage

### Email non reçu
- Vérifier les variables d'environnement
- Vérifier les logs du serveur
- Vérifier le dossier spam/courrier indésirable
- Tester la connexion SMTP

### Erreurs courantes
```bash
# Erreur d'authentification
Error: Invalid login: 535-5.7.8 Username and Password not accepted

# Solution : Vérifier EMAIL_USER et EMAIL_PASSWORD
```

### Logs utiles
```bash
# Succès
Email de bienvenue employé envoyé avec succès: <message-id>

# Échec
Erreur détaillée lors de l'envoi de l'email employé: { error: ... }
```

## Personnalisation

Le template d'email peut être modifié dans `server/services/emailService.js` :
- `getEmployeeWelcomeEmailTemplate()` : Template HTML
- `sendEmployeeWelcomeEmail()` : Logique d'envoi

## Sécurité et bonnes pratiques

1. **Ne jamais commiter** les vraies credentials dans le code
2. **Utiliser des mots de passe d'application** plutôt que le mot de passe principal
3. **Encourager le changement de mot de passe** lors de la première connexion
4. **Logs sécurisés** : Ne pas logger les mots de passe en clair 