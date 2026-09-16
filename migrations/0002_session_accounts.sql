ALTER TABLE sessions ADD COLUMN account_hash TEXT;
CREATE UNIQUE INDEX sessions_account ON sessions(account_hash) WHERE account_hash IS NOT NULL;
-- Legacy encrypted sessions cannot be indexed by account in SQL. Expire only
-- these ephemeral credentials; browser workspaces and all user data are untouched.
UPDATE sessions SET expires_at = 0 WHERE account_hash IS NULL;
