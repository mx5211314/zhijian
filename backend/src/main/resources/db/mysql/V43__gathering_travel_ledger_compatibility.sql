CREATE TABLE IF NOT EXISTS gathering_ledger (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  circle_id BIGINT NOT NULL,
  creator_id BIGINT NOT NULL,
  title VARCHAR(80) NOT NULL,
  description VARCHAR(500) NOT NULL,
  revision BIGINT NOT NULL DEFAULT 0,
  request_key VARCHAR(36) NOT NULL,
  request_hash VARCHAR(64) NOT NULL,
  created_at DATETIME(6) NOT NULL,
  updated_at DATETIME(6) NOT NULL,
  CONSTRAINT fk_ledger_circle FOREIGN KEY(circle_id) REFERENCES circle(id),
  CONSTRAINT fk_ledger_creator FOREIGN KEY(creator_id) REFERENCES app_user(id),
  CONSTRAINT uq_ledger_request UNIQUE(circle_id, creator_id, request_key)
);
CREATE TABLE IF NOT EXISTS ledger_participant (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  ledger_id BIGINT NOT NULL,
  user_id BIGINT NOT NULL,
  display_name VARCHAR(120) NOT NULL,
  CONSTRAINT fk_ledger_person_ledger FOREIGN KEY(ledger_id) REFERENCES gathering_ledger(id),
  CONSTRAINT fk_ledger_person_user FOREIGN KEY(user_id) REFERENCES app_user(id),
  CONSTRAINT uq_ledger_person UNIQUE(ledger_id, user_id)
);
CREATE TABLE IF NOT EXISTS ledger_expense (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  ledger_id BIGINT NOT NULL,
  purpose VARCHAR(100) NOT NULL,
  amount_cents BIGINT NOT NULL,
  payer_id BIGINT NOT NULL,
  recorded_by BIGINT NOT NULL,
  occurred_on DATE NOT NULL,
  split_mode VARCHAR(10) NOT NULL,
  request_key VARCHAR(36) NOT NULL,
  request_hash VARCHAR(64) NOT NULL,
  created_at DATETIME(6) NOT NULL,
  updated_at DATETIME(6) NOT NULL,
  voided_by BIGINT,
  voided_at DATETIME(6),
  void_reason VARCHAR(300) NOT NULL DEFAULT '',
  CONSTRAINT fk_ledger_exp_ledger FOREIGN KEY(ledger_id) REFERENCES gathering_ledger(id),
  CONSTRAINT fk_ledger_exp_payer FOREIGN KEY(ledger_id, payer_id) REFERENCES ledger_participant(ledger_id, user_id),
  CONSTRAINT fk_ledger_exp_recorder FOREIGN KEY(recorded_by) REFERENCES app_user(id),
  CONSTRAINT fk_ledger_exp_voider FOREIGN KEY(voided_by) REFERENCES app_user(id),
  CONSTRAINT uq_ledger_exp_request UNIQUE(ledger_id, recorded_by, request_key),
  CONSTRAINT uq_ledger_exp_id UNIQUE(id, ledger_id),
  CONSTRAINT ck_ledger_exp_amount CHECK(amount_cents > 0 AND amount_cents <= 99999999),
  CONSTRAINT ck_ledger_exp_mode CHECK(split_mode IN ('EQUAL', 'CUSTOM'))
);
CREATE TABLE IF NOT EXISTS ledger_expense_share (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  ledger_id BIGINT NOT NULL,
  expense_id BIGINT NOT NULL,
  user_id BIGINT NOT NULL,
  amount_cents BIGINT NOT NULL,
  CONSTRAINT fk_ledger_share_exp FOREIGN KEY(expense_id, ledger_id) REFERENCES ledger_expense(id, ledger_id),
  CONSTRAINT fk_ledger_share_person FOREIGN KEY(ledger_id, user_id) REFERENCES ledger_participant(ledger_id, user_id),
  CONSTRAINT uq_ledger_share UNIQUE(expense_id, user_id),
  CONSTRAINT ck_ledger_share_amount CHECK(amount_cents >= 0 AND amount_cents <= 99999999)
);
CREATE TABLE IF NOT EXISTS ledger_settlement (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  ledger_id BIGINT NOT NULL,
  from_user_id BIGINT NOT NULL,
  to_user_id BIGINT NOT NULL,
  amount_cents BIGINT NOT NULL,
  note VARCHAR(300) NOT NULL DEFAULT '',
  confirmed_by BIGINT NOT NULL,
  confirmed_at DATETIME(6) NOT NULL,
  request_key VARCHAR(36) NOT NULL,
  request_hash VARCHAR(64) NOT NULL,
  reversed_by BIGINT,
  reversed_at DATETIME(6),
  reverse_reason VARCHAR(300) NOT NULL DEFAULT '',
  CONSTRAINT fk_ledger_settle_ledger FOREIGN KEY(ledger_id) REFERENCES gathering_ledger(id),
  CONSTRAINT fk_ledger_settle_from FOREIGN KEY(ledger_id, from_user_id) REFERENCES ledger_participant(ledger_id, user_id),
  CONSTRAINT fk_ledger_settle_to FOREIGN KEY(ledger_id, to_user_id) REFERENCES ledger_participant(ledger_id, user_id),
  CONSTRAINT fk_ledger_settle_confirmer FOREIGN KEY(confirmed_by) REFERENCES app_user(id),
  CONSTRAINT fk_ledger_settle_reverser FOREIGN KEY(reversed_by) REFERENCES app_user(id),
  CONSTRAINT uq_ledger_settle_request UNIQUE(ledger_id, confirmed_by, request_key),
  CONSTRAINT ck_ledger_settle_amount CHECK(amount_cents > 0 AND amount_cents <= 99999999),
  CONSTRAINT ck_ledger_settle_people CHECK(from_user_id <> to_user_id)
);

