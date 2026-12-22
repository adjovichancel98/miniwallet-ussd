-- MiniWallet USSD : fonction de transfert
-- Tout se passe dans la base, en une seule transaction :
-- on bloque les deux comptes, on vérifie le solde, on débite, on crédite, on trace.

CREATE OR REPLACE FUNCTION transfer_money(p_from_phone VARCHAR, p_to_phone VARCHAR, p_amount NUMERIC)
RETURNS INTEGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_from    accounts%ROWTYPE;
  v_to      accounts%ROWTYPE;
  v_tx_id   INTEGER;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Montant invalide' USING ERRCODE = 'WA004';
  END IF;
  IF p_from_phone = p_to_phone THEN
    RAISE EXCEPTION 'Impossible de s''envoyer de l''argent à soi-même' USING ERRCODE = 'WA003';
  END IF;

  -- On bloque les deux comptes (FOR UPDATE), toujours dans le même ordre (par id)
  PERFORM 1 FROM accounts WHERE phone IN (p_from_phone, p_to_phone) ORDER BY id FOR UPDATE;

  SELECT * INTO v_from FROM accounts WHERE phone = p_from_phone;
  SELECT * INTO v_to   FROM accounts WHERE phone = p_to_phone;

  IF v_from.id IS NULL OR v_to.id IS NULL THEN
    RAISE EXCEPTION 'Compte introuvable' USING ERRCODE = 'WA001';
  END IF;
  IF v_from.balance < p_amount THEN
    RAISE EXCEPTION 'Solde insuffisant' USING ERRCODE = 'WA002';
  END IF;

  UPDATE accounts SET balance = balance - p_amount WHERE id = v_from.id;
  UPDATE accounts SET balance = balance + p_amount WHERE id = v_to.id;

  INSERT INTO transactions (type, from_account, to_account, amount)
  VALUES ('TRANSFERT', v_from.id, v_to.id, p_amount)
  RETURNING id INTO v_tx_id;

  RETURN v_tx_id;
END;
$$;