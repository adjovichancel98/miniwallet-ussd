-- MiniWallet USSD : schéma de la base
CREATE TABLE accounts (
  id          SERIAL PRIMARY KEY,
  phone       VARCHAR(15)  NOT NULL UNIQUE,
  full_name   VARCHAR(100) NOT NULL,
  pin_hash    TEXT         NOT NULL,
  balance     NUMERIC(14,0) NOT NULL DEFAULT 0 CHECK (balance >= 0),
  created_at  TIMESTAMP    NOT NULL DEFAULT NOW()
);

CREATE TABLE transactions (
  id           SERIAL PRIMARY KEY,
  type         VARCHAR(10)  NOT NULL CHECK (type IN ('DEPOT', 'TRANSFERT')),
  from_account INTEGER REFERENCES accounts(id),
  to_account   INTEGER NOT NULL REFERENCES accounts(id),
  amount       NUMERIC(14,0) NOT NULL CHECK (amount > 0),
  created_at   TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_tx_from ON transactions(from_account);
CREATE INDEX idx_tx_to   ON transactions(to_account);