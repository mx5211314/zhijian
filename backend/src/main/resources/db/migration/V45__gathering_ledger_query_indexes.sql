CREATE INDEX IF NOT EXISTS ix_ledger_circle ON gathering_ledger(circle_id, id);
CREATE INDEX IF NOT EXISTS ix_ledger_person_user ON ledger_participant(user_id, ledger_id);
CREATE INDEX IF NOT EXISTS ix_ledger_exp_date ON ledger_expense(ledger_id, occurred_on, id);
CREATE INDEX IF NOT EXISTS ix_ledger_share_ledger ON ledger_expense_share(ledger_id, expense_id);
CREATE INDEX IF NOT EXISTS ix_ledger_settle_ledger ON ledger_settlement(ledger_id, id);
