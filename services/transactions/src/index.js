// Service des transactions : transférer de l'argent et voir l'historique.
// Il demande au service des comptes de vérifier le PIN (appel entre microservices),
// puis laisse la base faire le transfert avec la fonction transfer_money.
const express = require('express');
const { Pool } = require('pg');

const app = express();
app.use(express.json());

const pool = new Pool({
  connectionString: process.env.DATABASE_URL || 'postgres://wallet:wallet@localhost:5432/wallet',
});
pool.on('error', (err) => console.error('Connexion à la base perdue :', err.message));

const ACCOUNTS_URL = process.env.ACCOUNTS_URL || 'http://localhost:3001';

// Codes d'erreur envoyés par la fonction SQL -> réponse HTTP
const SQL_ERRORS = {
  WA001: 404, // compte introuvable
  WA002: 422, // solde insuffisant
  WA003: 400, // même compte
  WA004: 400, // montant invalide
};

app.get('/health', async (req, res) => {
  await pool.query('SELECT 1');
  res.json({ service: 'transactions', status: 'ok' });
});

app.post('/transfers', async (req, res) => {
  const { fromPhone, toPhone, pin } = req.body;
  const amount = Number(req.body.amount);
  if (!fromPhone || !toPhone || !Number.isInteger(amount) || amount <= 0) {
    return res.status(400).json({ error: 'fromPhone, toPhone et un montant entier positif sont obligatoires' });
  }

  // 1. Vérifier le PIN auprès du service des comptes
  let check;
  try {
    check = await fetch(`${ACCOUNTS_URL}/accounts/${fromPhone}/verify-pin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: String(pin || '') }),
    });
  } catch {
    return res.status(503).json({ error: 'Service des comptes indisponible' });
  }
  if (check.status === 404) return res.status(404).json({ error: 'Compte introuvable' });
  if (!check.ok) return res.status(503).json({ error: 'Service des comptes indisponible' });
  const { valid } = await check.json();
  if (!valid) return res.status(401).json({ error: 'PIN incorrect' });

  // 2. Faire le transfert dans la base
  try {
    const result = await pool.query('SELECT transfer_money($1, $2, $3) AS id', [fromPhone, toPhone, amount]);
    const balance = await pool.query('SELECT balance FROM accounts WHERE phone = $1', [fromPhone]);
    res.status(201).json({
      transactionId: result.rows[0].id,
      fromPhone, toPhone, amount,
      newBalance: balance.rows[0].balance,
    });
  } catch (err) {
    if (SQL_ERRORS[err.code]) return res.status(SQL_ERRORS[err.code]).json({ error: err.message });
    throw err;
  }
});

// Historique d'un compte (les 5 dernières opérations par défaut)
app.get('/transactions/:phone', async (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 5, 50);
  const result = await pool.query(
    `SELECT t.id, t.type, t.amount, t.created_at,
            src.phone AS from_phone, dst.phone AS to_phone
       FROM transactions t
       LEFT JOIN accounts src ON src.id = t.from_account
       JOIN accounts dst ON dst.id = t.to_account
      WHERE src.phone = $1 OR dst.phone = $1
      ORDER BY t.id DESC
      LIMIT $2`,
    [req.params.phone, limit]
  );
  res.json(result.rows);
});

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Erreur interne' });
});

const PORT = process.env.PORT || 3002;
app.listen(PORT, () => console.log(`Service des transactions sur le port ${PORT}`));