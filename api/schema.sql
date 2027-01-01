CREATE TABLE IF NOT EXISTS users (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL,
  email text NOT NULL CHECK (email = lower(email)),
  created_at timestamptz NOT NULL DEFAULT now()
);
-- Who they are at the auth service, which keeps the passwords. Emails can change there, so they don't have to be unique here.
ALTER TABLE users ADD COLUMN IF NOT EXISTS auth_id uuid UNIQUE;
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_email_key;
-- Databases from before that still have a password column.
DO $$ BEGIN ALTER TABLE users ALTER COLUMN password DROP NOT NULL; EXCEPTION WHEN undefined_column THEN END $$;
-- Only a hash of the cookie is kept, so a leaked table can't sign anyone in.
CREATE TABLE IF NOT EXISTS sessions (
  token_hash bytea PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES users ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS cities (
  slug text PRIMARY KEY,
  name text NOT NULL,
  local_name text NOT NULL,
  lang text NOT NULL,
  position int NOT NULL
);
-- Asked for once, then remembered.
ALTER TABLE users ADD COLUMN IF NOT EXISTS city text REFERENCES cities;
CREATE TABLE IF NOT EXISTS venues (
  slug text PRIMARY KEY,
  city text NOT NULL REFERENCES cities,
  name text NOT NULL,
  local_name text,
  area text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('cinema', 'cricket', 'football', 'racing')),
  -- Which 3D model to load. NULL until that kind of venue is built.
  model text
);
CREATE TABLE IF NOT EXISTS events (
  slug text PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('movie', 'cricket', 'football', 'racing')),
  title text NOT NULL,
  local_title text,
  language text,
  certificate text,
  minutes int,
  genre text,
  about text NOT NULL
);
-- Databases from before there was racing.
ALTER TABLE venues DROP CONSTRAINT venues_kind_check, ADD CONSTRAINT venues_kind_check CHECK (kind IN ('cinema', 'cricket', 'football', 'racing'));
ALTER TABLE events DROP CONSTRAINT events_kind_check, ADD CONSTRAINT events_kind_check CHECK (kind IN ('movie', 'cricket', 'football', 'racing'));
-- Only real films have these. The made-up ones use the pictures in web/public/films.
ALTER TABLE events ADD COLUMN IF NOT EXISTS poster text, ADD COLUMN IF NOT EXISTS stills text[], ADD COLUMN IF NOT EXISTS trailer text,
  ADD COLUMN IF NOT EXISTS popularity real NOT NULL DEFAULT 0, ADD COLUMN IF NOT EXISTS seen_on date;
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
-- Set when the cinema has since moved to another hall. NULL means the one its venue has now.
ALTER TABLE shows ADD COLUMN IF NOT EXISTS model text;
CREATE INDEX IF NOT EXISTS shows_when ON shows (starts_at);

-- ---- Booking ----
ALTER TABLE users ADD COLUMN IF NOT EXISTS staff boolean NOT NULL DEFAULT false;

-- Every seat in each 3D model, from the same file that draws the hall.
CREATE TABLE IF NOT EXISTS seats (
  model text NOT NULL,
  seat text NOT NULL,
  section text NOT NULL,
  price int NOT NULL,
  PRIMARY KEY (model, seat)
);
CREATE TABLE IF NOT EXISTS orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id bigint NOT NULL REFERENCES users,
  show_id bigint NOT NULL REFERENCES shows,
  seats text[] NOT NULL,
  amount int NOT NULL,
  state text NOT NULL DEFAULT 'held' CHECK (state IN ('held', 'released', 'paid', 'refund_due', 'refunded')),
  expires_at timestamptz NOT NULL,
  razorpay_order text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- When we last asked Razorpay whether an unfinished order was paid after all.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS checked_at timestamptz;
CREATE INDEX IF NOT EXISTS orders_user ON orders (user_id, show_id);
-- One row per seat somebody has. The primary key is what stops a seat being sold twice.
CREATE TABLE IF NOT EXISTS show_seats (
  show_id bigint NOT NULL REFERENCES shows,
  seat text NOT NULL,
  order_id uuid NOT NULL REFERENCES orders,
  -- NULL means sold. A time in the past means free, whether or not the row is still here.
  held_until timestamptz,
  PRIMARY KEY (show_id, seat)
);
CREATE INDEX IF NOT EXISTS show_seats_order ON show_seats (order_id);
CREATE TABLE IF NOT EXISTS payments (
  id text PRIMARY KEY,
  order_id uuid NOT NULL REFERENCES orders,
  amount_paise bigint NOT NULL,
  state text NOT NULL CHECK (state IN ('kept', 'refund_due', 'refunded')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS tickets (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id uuid NOT NULL REFERENCES orders,
  seat text NOT NULL,
  used_at timestamptz,
  UNIQUE (order_id, seat)
);
-- Kept after a booking is cancelled, so the door can say why it doesn't work.
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS cancelled_at timestamptz;

-- A deleted account keeps its row, with nobody's name on it, because payments point at it.
ALTER TABLE users ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

-- ---- The rush ----
-- One waiting line per show. Everyone up to number let_in has been called.
CREATE TABLE IF NOT EXISTS lines (
  show_id bigint PRIMARY KEY REFERENCES shows ON DELETE CASCADE,
  last bigint NOT NULL DEFAULT 0,
  let_in bigint NOT NULL DEFAULT 0,
  moved_at timestamptz NOT NULL DEFAULT '-infinity'
);
CREATE TABLE IF NOT EXISTS line (
  show_id bigint NOT NULL REFERENCES lines ON DELETE CASCADE,
  user_id bigint NOT NULL REFERENCES users ON DELETE CASCADE,
  place bigint NOT NULL,
  let_in_at timestamptz,
  seen_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (show_id, user_id),
  UNIQUE (show_id, place)
);

-- ---- Emails ----
-- Whether the auth service has checked that the address is theirs. Nobody else is written to.
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_proven boolean NOT NULL DEFAULT false;
-- Written together with the sale or the cancellation, so an email is neither forgotten nor sent for something that didn't happen.
CREATE TABLE IF NOT EXISTS emails (
  order_id uuid NOT NULL REFERENCES orders,
  kind text NOT NULL CHECK (kind IN ('paid', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  -- Sent, or refused for good.
  done_at timestamptz,
  PRIMARY KEY (order_id, kind)
);
CREATE INDEX IF NOT EXISTS emails_waiting ON emails (created_at) WHERE done_at IS NULL;
