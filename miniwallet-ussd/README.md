# MiniWallet USSD

Un mini portefeuille mobile inspiré du Mobile Money. À terme, on pourra ouvrir un compte, déposer de l'argent et en transférer depuis un menu USSD.

Au Bénin, le Mobile Money fait partie du quotidien. J'ai commencé ce projet en décembre 2026 pour comprendre ce qui se passe derrière, et pour pratiquer les microservices, SQL et Docker sur un cas concret.

**Où j'en suis :** le service des comptes fonctionne. Les transferts et le menu USSD ne sont pas encore faits.

## Lancer le projet

Il faut Docker Desktop et Node.js 20 ou plus.

```bash
git clone https://github.com/adjovichancel98/miniwallet-ussd.git
cd miniwallet-ussd
docker compose up -d

cd services/accounts
npm install
export DATABASE_URL=postgres://wallet:wallet@localhost:5433/wallet
npm start
```

Le service tourne sur le port 3001. Pour vérifier : http://localhost:3001/health

PostgreSQL est exposé sur le port 5433 de la machine. Les identifiants ci-dessus servent uniquement en local.

## Essayer

Créer un compte, y déposer 5 000 FCFA, puis regarder le solde :

```bash
curl -X POST http://localhost:3001/accounts \
  -H 'Content-Type: application/json' \
  -d '{"phone":"22997000001","fullName":"Awa Test","pin":"1234"}'

curl -X POST http://localhost:3001/accounts/22997000001/deposit \
  -H 'Content-Type: application/json' \
  -d '{"amount":5000}'

curl http://localhost:3001/accounts/22997000001
```

## Routes disponibles

| Méthode | Route                         | Rôle                          |
| ------- | ----------------------------- | ----------------------------- |
| GET     | `/health`                     | État du service et de la base |
| POST    | `/accounts`                   | Créer un compte               |
| GET     | `/accounts/:phone`            | Voir un compte et son solde   |
| POST    | `/accounts/:phone/verify-pin` | Vérifier un PIN               |
| POST    | `/accounts/:phone/deposit`    | Faire un dépôt                |

En cas d'erreur, l'API renvoie 400 (données invalides), 404 (compte introuvable), 409 (numéro déjà utilisé) ou 500 (erreur imprévue).

## Architecture

Aujourd'hui, il y a un service Node.js / Express 5 et une base PostgreSQL 16 dans Docker. Voici ce que je vise :

```
Téléphone (menu USSD)
        |
Passerelle API (3000)
        |
        +--> Service des comptes (3001) <--+
        |                                  |
        +--> Service des transactions (3002)

Les deux services utilisent PostgreSQL.
```

La base contient deux tables : `accounts` pour les comptes et leur solde en FCFA, `transactions` pour l'historique des mouvements.

## Quelques choix

- Le PIN n'est jamais stocké en clair. Je garde une empreinte scrypt avec un sel aléatoire, et l'API ne la renvoie jamais.
- Le solde ne peut pas devenir négatif : une contrainte `CHECK` le bloque dans la base, même si le code a un bug.
- Un dépôt modifie le solde et écrit une ligne dans `transactions` au sein de la même transaction SQL. Si l'une des deux opérations échoue, tout est annulé.
- Les requêtes SQL sont paramétrées pour éviter les injections.

## La suite

- [x] Base de données et service des comptes
- [ ] Service des transactions, avec verrouillage des comptes pendant un transfert (PL/pgSQL)
- [ ] Passerelle API
- [ ] Menu USSD simulé
- [ ] Tous les services dans Docker Compose
- [ ] Tests automatiques avec GitHub Actions
- [ ] Dossier d'architecture (HLD et LLD) et rapport de capacité

## Limites

C'est un projet d'apprentissage, à ne pas utiliser avec de l'argent réel. Il n'y a pas encore d'authentification sur l'API, de HTTPS, de supervision, ni de protection contre une opération envoyée deux fois. Les services partageront aussi la même base, alors qu'en production chacun devrait avoir la sienne.

## Auteur

Chancel ADJOVI, Ingénieur en intelligence artificielle et Data Science
