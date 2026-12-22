// Service des comptes : créer un compte, voir le solde, vérifier le PIN, faire un dépôt.
const express = require('express');
const crypto = require('crypto');
const { Pool } = require('pg');

const app = express();
app.use(express.json());

const pool = new Pool({
  connectionString: process.env.DATABASE_URL || 'postgres://wallet:wallet@localhost:5432/wallet',
});
pool.on('error', (err) => console.error('Connexion à la base perdue :', err.message));

function hashPin(pin) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(pin, salt, 32).toString('hex');
  return `${salt}:${hash}`;
}
function checkPin(pin, stored) {
  const [salt, hash] = stored.split(':');
  const test = crypto.scryptSync(pin, salt, 32).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(test, 'hex'));
}

app.get('/health', async (req, res) => {
  await pool.query('SELECT 1');
  res.json({ service: 'accounts', status: 'ok' });
});

app.post('/accounts', async (req, res) => {
  const { phone, fullName, pin } = req.body;
  if (!phone || !fullName || !/^\d{4}$/.test(pin || '')) {
    return res.status(400).json({ error: 'phone, fullName et un PIN de 4 chiffres sont obligatoires' });
  }
  try {
    const result = await pool.query(
      'INSERT INTO accounts (phone, full_name, pin_hash) VALUES ($1, $2, $3) RETURNING id, phone, full_name, balance',
      [phone, fullName, hashPin(pin)]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'Ce numéro a déjà un compte' });
    throw err;
  }
});

app.get('/accounts/:phone', async (req, res) => {
  const result = await pool.query(
    'SELECT id, phone, full_name, balance FROM accounts WHERE phone = $1',
    [req.params.phone]
  );
  if (result.rowCount === 0) return res.status(404).json({ error: 'Compte introuvable' });
  res.json(result.rows[0]);
});

app.post('/accounts/:phone/verify-pin', async (req, res) => {
  const result = await pool.query('SELECT pin_hash FROM accounts WHERE phone = $1', [req.params.phone]);
  if (result.rowCount === 0) return res.status(404).json({ error: 'Compte introuvable' });
  res.json({ valid: checkPin(String(req.body.pin || ''), result.rows[0].pin_hash) });
});

app.post('/accounts/:phone/deposit', async (req, res) => {
  const amount = Number(req.body.amount);
  if (!Number.isInteger(amount) || amount <= 0) {
    return res.status(400).json({ error: 'Le montant doit être un entier positif' });
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const acc = await client.query(
      'UPDATE accounts SET balance = balance + $1 WHERE phone = $2 RETURNING id, balance',
      [amount, req.params.phone]
    );
    if (acc.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Compte introuvable' });
    }
    await client.query(
      "INSERT INTO transactions (type, to_account, amount) VALUES ('DEPOT', $1, $2)",
      [acc.rows[0].id, amount]
    );
    await client.query('COMMIT');
    res.json({ phone: req.params.phone, balance: acc.rows[0].balance });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
});

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Erreur interne' });
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => console.log(`Service des comptes sur le port ${PORT}`));