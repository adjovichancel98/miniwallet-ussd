// Teste les comptes, les transferts et la passerelle API de bout en bout.
// Lancement depuis la racine du projet : node scripts/test-api.js
const API = process.env.API_URL || 'http://localhost:3000/api';

async function call(method, path, body) {
  const res = await fetch(API + path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json() };
}

function check(label, result, expectedStatus) {
  const ok = result.status === expectedStatus;
  console.log(`${ok ? 'OK ' : 'ERREUR'}  ${label} -> ${result.status}`, JSON.stringify(result.data));
  if (!ok) process.exitCode = 1;
}

(async () => {
  const suffix = String(Date.now()).slice(-6);
  const awa = '22961' + suffix;
  const koffi = '22962' + suffix;

  check('Créer le compte de Awa', await call('POST', '/accounts', { phone: awa, fullName: 'Awa Test', pin: '1234' }), 201);
  check('Créer le compte de Koffi', await call('POST', '/accounts', { phone: koffi, fullName: 'Koffi Test', pin: '5678' }), 201);
  check('Dépôt de 10 000 F pour Awa', await call('POST', `/accounts/${awa}/deposit`, { amount: 10000 }), 200);

  check('Awa envoie 2 500 F à Koffi', await call('POST', '/transfers', { fromPhone: awa, toPhone: koffi, amount: 2500, pin: '1234' }), 201);
  check('Mauvais PIN', await call('POST', '/transfers', { fromPhone: awa, toPhone: koffi, amount: 100, pin: '0000' }), 401);
  check('Solde insuffisant', await call('POST', '/transfers', { fromPhone: awa, toPhone: koffi, amount: 999999, pin: '1234' }), 422);
  check('Destinataire inconnu', await call('POST', '/transfers', { fromPhone: awa, toPhone: '22900000000', amount: 100, pin: '1234' }), 404);
  check('Envoi à soi-même', await call('POST', '/transfers', { fromPhone: awa, toPhone: awa, amount: 100, pin: '1234' }), 400);

  check('Solde de Awa (7 500 attendu)', await call('GET', `/accounts/${awa}`), 200);
  check('Solde de Koffi (2 500 attendu)', await call('GET', `/accounts/${koffi}`), 200);
  check('Historique de Awa', await call('GET', `/transactions/${awa}`), 200);

  // 10 transferts de 500 F en même temps alors que Koffi n'a que 2 500 F :
  // exactement 5 doivent passer, et son solde ne doit jamais devenir négatif.
  const results = await Promise.all(
    Array.from({ length: 10 }, () => call('POST', '/transfers', { fromPhone: koffi, toPhone: awa, amount: 500, pin: '5678' }))
  );
  const passed = results.filter((r) => r.status === 201).length;
  const koffiAfter = await call('GET', `/accounts/${koffi}`);
  const ok = passed === 5 && koffiAfter.data.balance === '0';
  console.log(`${ok ? 'OK ' : 'ERREUR'}  10 transferts en même temps -> ${passed} acceptés, solde de Koffi = ${koffiAfter.data.balance}`);
  if (!ok) process.exitCode = 1;
})().catch((err) => {
  console.error('Impossible de joindre la passerelle. Les 3 services sont-ils lancés ?', err.message);
  process.exitCode = 1;
});