-- "Continue with Google" for customers and riders (decision Dec 14, 2026).
-- users.google_id = Google's id for the person (the token's "sub"). An account made with Google has no password,
-- so password_hash may be null, but every account keeps at least one way to log in.
-- Safe to run twice. Run once on Supabase (back up first) BEFORE merging the code that uses it.
ALTER TABLE users ADD COLUMN IF NOT EXISTS google_id varchar(255);
ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;

ALTER TABLE users DROP CONSTRAINT IF EXISTS users_google_id_key;
ALTER TABLE users ADD CONSTRAINT users_google_id_key UNIQUE (google_id);
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_login_check;
ALTER TABLE users ADD CONSTRAINT users_login_check CHECK (password_hash IS NOT NULL OR google_id IS NOT NULL);

COMMENT ON TABLE users IS 'One account for all roles: customer, rider, operator, admin (owner). Customers and riders may also sign in with Google (google_id); a Google-only account has no password.';
