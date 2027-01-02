<p align="center">
  <img src="docs/media/mark.svg" width="72" alt="Standpoint logo: a seat, and everything you see from it">
</p>

<h1 align="center">Standpoint</h1>

<p align="center">
  <b>See the view from your seat before you book it, from a booking engine that never sells a seat twice.</b>
</p>

<p align="center">
  <a href="https://tickets.dhiranreddy.cyou"><b>Live site</b></a> ·
  <a href="docs/media/demo.mp4"><b>Demo video</b></a> ·
  <a href="docs/rush.md">The 5,000-buyer test</a> ·
  <a href="docs/grounds.md">How the grounds were measured</a> ·
  <a href="docs/design.md">Design</a> ·
  <a href="#run-it">Run it</a> ·
  <a href="#put-it-online">Deployment</a>
</p>

<p align="center">
  <a href="https://github.com/DhiranReddy/Standpoint-Ticketing/actions/workflows/tests.yml"><img alt="Tests" src="https://github.com/DhiranReddy/Standpoint-Ticketing/actions/workflows/tests.yml/badge.svg"></a>
  <img alt="Next.js" src="https://img.shields.io/badge/Next.js_16-000?logo=nextdotjs&logoColor=white">
  <img alt="React" src="https://img.shields.io/badge/React_19-149ECA?logo=react&logoColor=white">
  <img alt="three.js" src="https://img.shields.io/badge/three.js-000?logo=threedotjs&logoColor=white">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white">
  <img alt="Python" src="https://img.shields.io/badge/Python_3.13-3776AB?logo=python&logoColor=white">
  <img alt="FastAPI" src="https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white">
  <img alt="Postgres" src="https://img.shields.io/badge/Postgres-Neon-4169E1?logo=postgresql&logoColor=white">
  <img alt="Razorpay" src="https://img.shields.io/badge/Razorpay-test_mode-0C2451?logo=razorpay&logoColor=white">
  <img alt="Render" src="https://img.shields.io/badge/API-Render-46E3B7?logo=render&logoColor=white">
  <img alt="Vercel" src="https://img.shields.io/badge/Web-Vercel-000?logo=vercel&logoColor=white">
  <a href="LICENSE"><img alt="MIT licence" src="https://img.shields.io/badge/licence-MIT-555"></a>
</p>

<p align="center">
  <a href="docs/media/demo.mp4"><img src="docs/media/ground.gif" width="900" alt="From a whole cricket ground to one stand, one block and the view from seat C18"></a>
  <br><sub>From the whole ground to one seat. Click for the two-minute video of a full booking.<br>Recordings use a local copy with made-up films. The live API is on free hosting, so the first visit can take a minute to wake it.</sub>
</p>

---

## What Standpoint is

Booking sites show you a grid of squares and hope for the best. Standpoint is a seat-booking
platform for Indian venues where you **sit in the seat first**: cinemas, cricket and football
grounds, and a Formula 1 circuit, all in 3D. Every seat has a view score and a price,
and outdoors the time the sun leaves it. Compare a few, pay, and get a ticket that works once at the door.

The engine behind it has one job: never sell the same seat twice, even when thousands of
people want it at once.

> Designed, built, tested and deployed end to end by **Dhiran Reddy**.
> This repository is the full source: site, API, 3D venues, the tools that made them, tests and CI.

---

## The test that matters

5,000 simulated buyers rushed one cricket match, on one laptop:

| | |
|---|---|
| Seats sold twice | 0 of 11,049 |
| Requests that failed | 0 of 125,473 |
| Time to answer a hold, for 95% of them | 6 ms or less (the goal was 300 ms) |

[How it was run, what broke, and what was fixed](docs/rush.md). It ran on a laptop, not on the free hosting described below, which is far smaller.

---

## Product tour

### Pick a city, then something to watch

<img src="docs/media/browse.gif" width="900" alt="Signing in, choosing a city from railway station boards, and the films on in Bengaluru">

Seven cities and a Formula 1 circuit, on boards like the ones at their railway stations, each in
its own script. Every cinema is real, and with a free TMDB key so are the films.

### Sit in any cinema seat

<img src="docs/media/cinema.gif" width="900" alt="Flying from the back of a cinema hall to seat E13 and looking around">

Tap a seat to fly to it, then look around. The film plays on the screen and its colours light the
hall. The ticket says how far away the screen is, how much of your view it fills and what that
feels like for a whole film.

### Find the best seats together

<img src="docs/media/finder.gif" width="900" alt="Asking for four seats together and landing in the best ones that are free">

Say how many and how much. It finds free seats side by side and scores each group by its
**worst** view, so one bad seat can't hide among good ones.

### Pay, and watch your tickets print

<img src="docs/media/machine.gif" width="900" alt="Four tickets printing from a machine, then their entry codes, then a PAID stamp">

Your seats are held for five minutes while you pay. Then the ticket machine starts, and the entry
codes come out only once Razorpay confirms the money. Add it to Google or Apple Calendar from there.

### A whole Formula 1 circuit

<img src="docs/media/circuit.gif" width="900" alt="The Buddh International Circuit, then its main grandstand, then the view from seat K15">

93,010 seats in 16 stands, with cars going round and how much of the track each seat sees.

### All of it on a phone

<table><tr>
<td width="300"><img src="docs/media/phone.gif" width="300" alt="A booking on a phone, from signing in to a printed ticket"></td>
<td>The same halls and grounds in 3D, with a seat map that works by keyboard and screen
reader for devices that can't show them.<br><br>A ground is drawn again only when something
in it changes, so a still picture costs the battery nothing.<br><br>If a sale is busy, you get a
number in a waiting line that moves in order of arrival.</td>
</tr></table>

### Emails that look like the ticket

<img src="docs/media/emails.png" width="900" alt="The booking email and the cancellation email, both laid out like a ticket">

One when you book and one if you cancel. Entry codes are never in them, so a forwarded email
lets nobody in.

---

## Everything it does

- Three cinema halls of 89, 243 and 396 seats, each generated from [its own config file](web/venues/cinema.ts) and matched to cinemas by type
- Tap any seat to fly to it, then drag, pinch or use the arrow keys to look around
- The house lights fall when you sit, and the film lights the room
- A view score for every seat, from how wide the screen looks, how far off centre you are, and how much you look up
- Compare up to ten seats by view and price
- Find the best free seats side by side for your group and budget, scored by the worst view among them
- A flat seat map that works by keyboard and screen reader, and takes over when a device has no 3D
- A cricket and a football ground in each of the seven cities, up to 67,000 seats, with stands, tiers, roofs and streets that follow real ones. Pick a stand to see all of it, then a block, then a seat, and see how far off the pitch is and when the sun leaves you. [What's measured and what's estimated](docs/grounds.md)
- The Buddh International Circuit, with 93,010 seats in 16 stands, cars going round, and how much of the track each seat sees
- Ten or eleven real cinemas in each of seven cities, and a rolling week of films, with cricket and football fixtures between real teams
- Some seats already taken in every show, in groups, so a new one never looks empty
- Sign in by email, Google or GitHub
- Your city is asked for once, then remembered in your browser and on your account. Change it at the top of the page
- Films in several cinemas first, the rest in a short list, with a search and a cinema filter
- A privacy page in plain words, where you can delete your account
- Showtimes by cinema and day, each opening the hall with that film on its screen
- Hold up to ten seats for five minutes, all or none, with a clock that shows what's left. Five holds an hour without paying is the limit, so nobody can keep seats off sale
- Share a link to the seats you're looking at
- Pay through Razorpay's test mode, then get a signed QR ticket for each seat that works once at the door
- Cancel a booking up to two hours before the start for a full refund, and its seats go straight back on sale
- Once you've paid, a ticket machine prints your tickets, and their codes come out when the money is confirmed
- Add a booking to Google Calendar or Apple Calendar
- With a free Resend key: an email when you book and another if you cancel, with the seats and a link but never the entry codes
- A ground is drawn again only when something in it changes, so a still picture costs a phone nothing
- Seats other people take fold up while you watch
- When a sale is busy, a waiting line in arrival order that shows your number
- With a free TMDB key: every film TMDB lists in Indian theatres now, with each city's own language first and a language filter, their pictures on the hall's screen, and their trailers from your seat

Payments are test payments, so no real money moves. The cinemas, grounds and teams are real, and named only to say which is which: none of them has anything to do with this project. Every showtime, fixture and price is made up. The films are real if you add a TMDB key, and made up if you don't. Map data and most cinema names © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors.

---

## Run it

### With Docker

Needs Docker and Node 22 or newer.

```bash
docker compose up --build -d   # database and API
cd web
npm install
npm run dev
```

Then open http://localhost:3000. The first start fills the database with cities, films and a week of shows.

### Without Docker

Needs Postgres 15 or newer, Python 3.13 and Node 22 or newer. Once, from the project folder:

```bash
createdb standpoint
python3 -m venv api/.venv
api/.venv/bin/pip install -r api/requirements-dev.txt
(cd web && npm install)
```

Then in two terminals:

```bash
# The API
cd api
DATABASE_URL=postgresql://localhost:5432/standpoint .venv/bin/uvicorn main:app --port 8010 --reload
```

```bash
# The site, at http://localhost:3000
cd web
npm run dev
```

If your Postgres needs a name and password, put them in the address: `postgresql://name:password@localhost:5432/standpoint`.

### Real films

Without a key you get five made-up films. For the real ones, [make a TMDB account](https://www.themoviedb.org/signup), ask for an API key in its settings, and put it in a file called `.env` beside `compose.yaml`:

```
TMDB_API_KEY=your_key
```

Docker reads that file by itself. Without Docker, add `--env-file ../.env` to the `uvicorn` command. The list refreshes once a day, and a show somebody has booked never changes film.

Some Indian networks block themoviedb.org. The API uses TMDB's other address, `api.tmdb.org`, which has worked where the main one is blocked. You still need to open the main site once to get the key.

Trailers play in YouTube's own player, laid over the screen, because YouTube's rules don't allow downloading its videos or covering the player.

This product uses the TMDB API but is not endorsed or certified by TMDB.

### Signing in

Accounts live in a separate [auth service](https://github.com/DhiranReddy/auth-service), at `https://auth.dhiranreddy.cyou`. Standpoint has to be registered there once, by whoever holds the service's admin key:

```bash
curl -X POST https://auth.dhiranreddy.cyou/admin/projects \
  -H "X-Admin-Key: $ADMIN_API_KEY" -H "Content-Type: application/json" \
  -d '{"id":"standpoint","name":"Standpoint","redirect_urls":["http://localhost:3000/api/auth/callback","https://tickets.dhiranreddy.cyou/api/auth/callback"]}'
```

The addresses are where Google and GitHub sign-in may come back to, so list every address the site runs at. To use your own copy of the service, set `AUTH_URL` and `AUTH_PROJECT` for the API. Until the project is registered you can look around, but not sign in.

### Paying

Everything up to the Pay button works without any setup. To pay without a Razorpay account, run `python3 tools/fake_razorpay.py` and start the API (without Docker) with the settings it prints. It signs its answers the same way the real one does.

To use Razorpay itself:

1. In the Razorpay dashboard, switch to test mode and [make an API key](https://dashboard.razorpay.com/app/website-app-settings/api-keys).
2. Put `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` in the `.env` file beside `compose.yaml`, and restart the API.
3. Book a seat, and pay with one of [Razorpay's test cards](https://razorpay.com/docs/payments/payments/test-card-details/).

That is enough on your own machine. Once the site is online, also add a webhook to `https://<your site>/api/razorpay/webhook` for `payment.captured` and `order.paid`, and set its secret as `RAZORPAY_WEBHOOK_SECRET`. It tells the site at once when somebody pays and closes the page. Without it, the API asks Razorpay about unfinished orders every minute, for an hour.

Live keys are refused.

### Emails

Without a key no emails are sent. To send one when a booking is paid and another when it's cancelled:

1. In [Resend](https://resend.com), add a domain you own and the DNS records it asks for.
2. Make an API key that can only send, and put it in `.env` with the address to send from:

```
RESEND_API_KEY=your_key
MAIL_FROM=Standpoint <tickets@your-domain.com>
```

Only people whose address the auth service has checked get one, and only about bookings made after the key was added. An email never holds up a booking: it is written down with the sale and sent afterwards. If Resend can't take it, the API tries again every minute for 23 hours, and Resend makes sure a repeat isn't delivered twice. Entry codes stay on the site, so a forwarded email lets nobody in.

### Checking tickets

The QR code is a link to `SITE_URL` (`http://localhost:3000` unless you set it). Door staff open it with any phone camera while signed in. To make someone door staff:

```bash
psql standpoint -c "UPDATE users SET staff = true WHERE email = 'you@example.com'"
```

### Tests

GitHub runs all of these on every push, and a change only goes live once they pass. To run them yourself:

```bash
cd web && npm test
```

```bash
createdb standpoint_test
DATABASE_URL=postgresql://localhost:5432/standpoint_test api/.venv/bin/pytest api
```

One more test makes a whole booking in Chrome: sign in, find seats, hold, pay, get tickets, cancel. It starts the site and the API itself, with stand-ins for the auth service and Razorpay.

```bash
createdb standpoint_e2e
cd web && npm run test:booking
```

With Docker's database instead, make it with `docker compose exec db createdb -U standpoint standpoint_test` and use `postgresql://standpoint:standpoint@localhost:5433/standpoint_test`.

## Put it online

The site is on [Vercel](https://vercel.com), the API on [Render](https://render.com), described in [render.yaml](render.yaml), and the database on [Neon](https://neon.com). All of it runs on free plans, and all of it is in Singapore.

1. Make a Neon project in Singapore, next to the API, and copy its connection string with connection pooling off: the API keeps its own pool.
2. Fork this repository, then in Render choose New, then Blueprint, and pick your fork.
3. Render asks for `DATABASE_URL`, which is that connection string, `SITE_URL`, which is the address the site will have, and five keys. The keys are optional: `TMDB_API_KEY` for real films, the three `RAZORPAY_` ones for test payments, and `RESEND_API_KEY` for [emails](#emails). Without them the films are made up, nobody can pay and no emails go out. To send from your own domain, add `MAIL_FROM` too.
4. In Vercel, import the same fork with `web` as its root directory, and set `API_URL` to the API's address on Render. To hold changes back until the tests pass, add the GitHub checks under Deployment Checks.
5. Register your site's address with the auth service, as in [Signing in](#signing-in). Without that nobody can sign in.
6. For payments, you can add a webhook in Razorpay's test mode to `https://<your site>/api/razorpay/webhook`, as in [Paying](#paying).

Free plans have limits: the API sleeps after 15 quiet minutes and takes a minute or two to wake. A small Cloudflare Worker keeps it awake from 9 AM to 9 PM in India. Films, matches and cities still open at once, because Vercel keeps a copy of them. Seats, signing in and paying need the API, so they wait for it. [A check](.github/workflows/watch.yml) looks at the API and every city three times a day, and GitHub emails you if either has nothing to show. Errors in people's browsers go to the site's log on Vercel, which the free plan keeps for an hour. Neon sleeps too, and wakes by itself.

## How a seat is never sold twice

Every seat somebody has is one row in `show_seats`, and its primary key is the show and the seat. Holding seats is a single insert that can only replace a row whose five minutes are up. If it gets fewer seats than were asked for, the whole transaction is undone. So when forty people press the button together, Postgres picks one, and the [tests](api/tests/test_booking.py) check that it does.

A seat is sold only on Razorpay's word: either its signed webhook, or a signed receipt that the API checks and then looks up with Razorpay itself. The browser saying so is never enough. If the payment comes after the hold ran out, the buyer still gets the seats if they're free, and a refund if they aren't.

## Accounts

The auth service keeps the passwords, and the form sends them straight there. Standpoint never sees one. It gets a short-lived token, asks the service whose it is and that it was made for Standpoint, then sets its own cookie: a random token whose hash is all the database keeps. Set `COOKIE_SECURE=1` when serving over HTTPS; the API then also insists on a `TICKET_SECRET`, which signs the tickets.

## How the hall is made

Real-time lighting this detailed would be too slow for most phones, so the light is worked out ahead of time:

1. `tools/hall.py` models the hall and seats from the venue config
2. `tools/bake.py` traces the light in Blender, once for the house lights and once for the screen, and saves it as small images
3. The web app looks the light up and tints the screen's share with the colour of the film as it plays

To rebuild after changing the config:

```bash
pip install bpy numpy opencv-python
python tools/bake.py web/venues/cinema.json web/public/venues/cinema --size 2048 --samples 48
```

`tools/render_film.py` and `tools/posters.py` render the films and their posters, and `tools/textures.py` draws the fabric, carpet and timber.

## How the grounds are made

Each ground is one file in [web/venues](web/venues) that the site and the API both read. `tools/grounds.py` writes them, and `tools/around.py` fetches the streets and buildings around each from OpenStreetMap. The site builds every stand, roof and seat from that file in the browser. [docs/grounds.md](docs/grounds.md) has the sources.

## Known limits

- The frame rate hasn't been measured on a real mid-range Android phone.
- The webhook has only been tried with the stand-in. Paying and refunding have also been tried with real Razorpay test keys.
- Cinema halls are estimates. Few cinemas publish a seating plan, so luxury screens share a small hall, single screens and giant screens share a large one, and the rest share a middle one.
- The Delhi cricket ground has at least 19% fewer seats than the published figures, which disagree with each other.
- The circuit's ground is flat. The real one rises and falls.

The goals and booking rules are in [docs/design.md](docs/design.md).

## How the view score works

It starts at 100. Points come off when the screen fills less than 36° or more than 55° of your view, when you sit off centre, and when the top of the screen is more than 20° above eye level. It is a rule of thumb, not a standard, and it doesn't account for a tall person in front of you. The code is in [web/lib/venue.ts](web/lib/venue.ts).

In a stadium it is about how near you are, how high, and your angle to the pitch. Columns and the railing in front of an upper tier cost points too, by how much of the field the railing hides. That code is in [web/lib/stadium.ts](web/lib/stadium.ts).

## Built with

Next.js, FastAPI, Postgres, React Three Fiber, three.js, Blender, Tailwind CSS, Vitest. The typeface is Anek, by Ek Type.

## Licence

The code is under the [MIT licence](LICENSE). Some things in here belong to others: the streets around each ground come from [OpenStreetMap](https://www.openstreetmap.org/copyright) under the Open Database License, film details and posters come from TMDB, and team and venue names belong to their owners. Standpoint has no link with any of them.
