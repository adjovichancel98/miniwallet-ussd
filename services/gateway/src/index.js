// Passerelle API : le point d'entrée unique.
// Le client (et plus tard le menu USSD) parle seulement à la passerelle,
// qui renvoie chaque demande vers le bon service.
const express = require('express');
const { createProxyMiddleware } = require('http-proxy-middleware');

const app = express();

const ACCOUNTS_URL = process.env.ACCOUNTS_URL || 'http://localhost:3001';
const TRANSACTIONS_URL = process.env.TRANSACTIONS_URL || 'http://localhost:3002';

// Journal simple : chaque demande, son code de réponse et sa durée
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    console.log(`${req.method} ${req.originalUrl} -> ${res.statusCode} (${Date.now() - start} ms)`);
  });
  next();
});

app.get('/health', (req, res) => res.json({ service: 'gateway', status: 'ok' }));

// Si un service ne répond pas, la passerelle le dit proprement
const onError = (err, req, res) => {
  res.status(503).json({ error: 'Service indisponible' });
};

app.use('/api/accounts', createProxyMiddleware({ target: `${ACCOUNTS_URL}/accounts`, on: { error: onError } }));
app.use('/api/transfers', createProxyMiddleware({ target: `${TRANSACTIONS_URL}/transfers`, on: { error: onError } }));
app.use('/api/transactions', createProxyMiddleware({ target: `${TRANSACTIONS_URL}/transactions`, on: { error: onError } }));

app.use((req, res) => res.status(404).json({ error: 'Route inconnue' }));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Passerelle API sur le port ${PORT}`));