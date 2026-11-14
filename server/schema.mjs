export const schema = `
CREATE TABLE IF NOT EXISTS clinic_settings (id integer PRIMARY KEY CHECK(id=1), data jsonb NOT NULL);
INSERT INTO clinic_settings VALUES (1, '{"enabled":false}') ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS patients (
 id text PRIMARY KEY, contact_hash text UNIQUE NOT NULL, payload text NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS appointments (
 id text PRIMARY KEY, patient_id text NOT NULL REFERENCES patients(id), series_id text NOT NULL,
 professional_id text NOT NULL, starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL,
 status text NOT NULL DEFAULT 'confirmed' CHECK(status IN ('confirmed','attended','no_show','cancelled')),
 price_cents integer NOT NULL DEFAULT 0 CHECK(price_cents>=0), created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(ends_at > starts_at)
);
CREATE INDEX IF NOT EXISTS appointment_schedule ON appointments(professional_id,starts_at,ends_at);
CREATE INDEX IF NOT EXISTS appointment_patient ON appointments(patient_id,starts_at);
CREATE TABLE IF NOT EXISTS inbox (
 id text PRIMARY KEY, payload text NOT NULL, state text NOT NULL DEFAULT 'pending',
 attempts integer NOT NULL DEFAULT 0, error_code text, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS outbox (
 id text PRIMARY KEY, patient_id text NOT NULL REFERENCES patients(id), appointment_id text,
 payload text NOT NULL, state text NOT NULL DEFAULT 'pending', error_code text,
 provider_id text, due_at timestamptz NOT NULL DEFAULT now(), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS worker_lock (id integer PRIMARY KEY, token text, until_at timestamptz);
INSERT INTO worker_lock(id) VALUES(1) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS access_attempts (id text PRIMARY KEY, count integer NOT NULL DEFAULT 0, expires_at timestamptz NOT NULL);
`;
