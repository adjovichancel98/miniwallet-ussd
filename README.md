# MiniWallet USSD

Un mini portefeuille mobile inspiré du Mobile Money. On peut déjà ouvrir un compte, déposer de l'argent et en transférer à un autre compte. À terme, tout cela se fera depuis un menu USSD.

Au Bénin, le Mobile Money fait partie du quotidien. J'ai commencé ce projet en décembre 2026 pour comprendre ce qui se passe derrière, et pour pratiquer les microservices, SQL et Docker sur un cas concret.

**Où j'en suis :** le service des comptes, le service des transactions et la passerelle API fonctionnent, et un script teste le tout de bout en bout. Le menu USSD n'est pas encore fait.

## Lancer le projet

Il faut Docker Desktop et Node.js 20 ou plus.

D'abord la base de données :

```bash
git clone https://github.com/adjovichancel98/miniwallet-ussd.git
cd miniwallet-ussd
docker compose up -d
```

Puis chaque service dans son propre terminal, en partant de la racine du projet :

```bash
# Terminal 1 : service des comptes (port 3001)
cd services/accounts
npm install
export DATABASE_URL=postgres://wallet:wallet@localhost:5433/wallet
npm start

# Terminal 2 : service des transactions (port 3002)
cd services/transactions
npm install
export DATABASE_URL=postgres://wallet:wallet@localhost:5433/wallet
npm start

# Terminal 3 : passerelle API (port 3000)
cd services/gateway
npm install
npm start
```

Pour vérifier : http://localhost:3000/health

PostgreSQL est exposé sur le port 5433 de la machine. Les identifiants ci-dessus servent uniquement en local.

## Tester

Un script vérifie tout le parcours : création de comptes, dépôt, transfert, erreurs, historique, et 10 transferts lancés en même temps. Dans un quatrième terminal, à la racine du projet :

```bash
node scripts/test-api.js
```

Chaque ligne doit commencer par `OK`.

## Essayer à la main

Tout passe par la passerelle, sur le port 3000. Créer deux comptes, déposer 5 000 FCFA sur le premier, envoyer 2 000 FCFA au second, puis regarder l'historique :

```bash
curl -X POST http://localhost:3000/api/accounts \
  -H 'Content-Type: application/json' \
  -d '{"phone":"22997000001","fullName":"Awa Test","pin":"1234"}'

curl -X POST http://localhost:3000/api/accounts \
  -H 'Content-Type: application/json' \
  -d '{"phone":"22997000002","fullName":"Koffi Test","pin":"5678"}'

curl -X POST http://localhost:3000/api/accounts/22997000001/deposit \
  -H 'Content-Type: application/json' \
  -d '{"amount":5000}'

curl -X POST http://localhost:3000/api/transfers \
  -H 'Content-Type: application/json' \
  -d '{"fromPhone":"22997000001","toPhone":"22997000002","amount":2000,"pin":"1234"}'

curl http://localhost:3000/api/transactions/22997000001
```

## Routes disponibles

Via la passerelle (port 3000) :

| Méthode | Route                              | Rôle                                      |
| ------- | ---------------------------------- | ----------------------------------------- |
| GET     | `/health`                          | État de la passerelle                     |
| POST    | `/api/accounts`                    | Créer un compte                           |
| GET     | `/api/accounts/:phone`             | Voir un compte et son solde               |
| POST    | `/api/accounts/:phone/verify-pin`  | Vérifier un PIN                           |
| POST    | `/api/accounts/:phone/deposit`     | Faire un dépôt                            |
| POST    | `/api/transfers`                   | Envoyer de l'argent (PIN obligatoire)     |
| GET     | `/api/transactions/:phone?limit=5` | Voir les dernières opérations d'un compte |

En cas d'erreur, l'API renvoie :

| Code | Cas                                                                    |
| ---- | ---------------------------------------------------------------------- |
| 400  | Données invalides, ou envoi à son propre numéro                        |
| 401  | PIN incorrect                                                          |
| 404  | Compte introuvable, ou route inconnue                                  |
| 409  | Numéro déjà utilisé                                                    |
| 422  | Solde insuffisant                                                      |
| 503  | Un service ne répond pas : la passerelle le signale au lieu de planter |
| 500  | Erreur imprévue                                                        |

## Architecture

Trois services Node.js / Express 5 et une base PostgreSQL 16 dans Docker :

```
Client (curl, script de test, plus tard le menu USSD)
        |
Passerelle API (3000)
        |
        +--> Service des comptes (3001) <--+
        |                                  | vérifie le PIN
        +--> Service des transactions (3002)

Les deux services utilisent PostgreSQL (port 5433 sur la machine).
```

La base contient deux tables : `accounts` pour les comptes et leur solde en FCFA, `transactions` pour l'historique des mouvements. Elle contient aussi une fonction PL/pgSQL, `transfer_money`, qui fait les transferts.

## Quelques choix

- Le PIN n'est jamais stocké en clair. Je garde une empreinte scrypt avec un sel aléatoire, et l'API ne la renvoie jamais.
- Le solde ne peut pas devenir négatif : une contrainte `CHECK` le bloque dans la base, même si le code a un bug.
- Un dépôt modifie le solde et écrit une ligne dans `transactions` au sein de la même transaction SQL. Si l'une des deux opérations échoue, tout est annulé.
- Un transfert passe par la fonction `transfer_money`. Elle verrouille les deux comptes (`FOR UPDATE`), toujours dans le même ordre pour éviter les blocages, débite, crédite et écrit l'historique d'un seul coup. J'ai testé 10 transferts lancés en même temps sur un compte qui ne pouvait en payer que 5 : exactement 5 passent, et le solde finit à 0.
- Le service des transactions ne lit pas les PIN lui-même : il demande au service des comptes de vérifier, par un appel HTTP. Si ce service ne répond pas, le transfert est refusé avec un code 503.
- La passerelle est la seule porte d'entrée. Les clients n'ont pas besoin de connaître le port de chaque service.
- Les requêtes SQL sont paramétrées pour éviter les injections.

## La suite

- [x] Base de données et service des comptes
- [x] Service des transactions, avec verrouillage des comptes pendant un transfert (PL/pgSQL)
- [x] Passerelle API
- [x] Script de test de bout en bout
- [ ] Menu USSD simulé
- [ ] Tous les services dans Docker Compose
- [ ] Tests automatiques avec GitHub Actions
- [ ] Dossier d'architecture (HLD et LLD) et rapport de capacité

## Limites

C'est un projet d'apprentissage, à ne pas utiliser avec de l'argent réel. Il n'y a pas encore d'authentification sur l'API, de HTTPS, de supervision, ni de protection contre une opération envoyée deux fois. Les deux services partagent aussi la même base, alors qu'en production chacun devrait avoir la sienne.

## Auteur

Chancel ADJOVI, Ingénieur en intelligence artificielle et Data Science
