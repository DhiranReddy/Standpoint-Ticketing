CREATE TABLE IF NOT EXISTS users (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL,
  email text NOT NULL UNIQUE CHECK (email = lower(email)),
  password text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- Only a hash of the cookie is kept, so a leaked table can't sign anyone in.
CREATE TABLE IF NOT EXISTS sessions (
  token_hash bytea PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES users ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS failed_logins (
  key text NOT NULL,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS failed_logins_key ON failed_logins (key, at);

CREATE TABLE IF NOT EXISTS cities (
  slug text PRIMARY KEY,
  name text NOT NULL,
  local_name text NOT NULL,
  lang text NOT NULL,
  position int NOT NULL
);
CREATE TABLE IF NOT EXISTS venues (
  slug text PRIMARY KEY,
  city text NOT NULL REFERENCES cities,
  name text NOT NULL,
  local_name text,
  area text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('cinema', 'cricket', 'football')),
  -- Which 3D model to load. NULL until that kind of venue is built.
  model text
);
CREATE TABLE IF NOT EXISTS events (
  slug text PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('movie', 'cricket', 'football')),
  title text NOT NULL,
  local_title text,
  language text,
  certificate text,
  minutes int,
  genre text,
  about text NOT NULL
);
CREATE TABLE IF NOT EXISTS shows (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event text NOT NULL REFERENCES events,
  venue text NOT NULL REFERENCES venues,
  starts_at timestamptz NOT NULL,
  format text NOT NULL,
  price_from int NOT NULL,
  -- NULL means the seats are open now.
  on_sale_at timestamptz,
  UNIQUE (venue, starts_at, format)
);
CREATE INDEX IF NOT EXISTS shows_when ON shows (starts_at);
