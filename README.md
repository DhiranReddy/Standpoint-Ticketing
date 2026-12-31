# Standpoint

See the view from your seat before you book it.

Standpoint is a seat-booking platform for Indian venues: cinemas first, then cricket and football stadiums. You sit in any seat in 3D, compare a few, and pick. The booking engine being built behind it has one job: never sell the same seat twice, even when thousands of people want it at once.

![Choosing a city from railway station boards](docs/images/cities.png)

![Films in Bengaluru with showtimes by cinema](docs/images/films.png)

![The cinema hall in 3D, with free and taken seats](docs/images/hall.png)

![The view from seat H14 during Carrom, with the film lighting the hall](docs/images/seat-view.png)

![On a phone: the hall, the rows up close, and the view from a seat](docs/images/phone.png)

## What works today

- A 243-seat cinema hall, generated from [one config file](web/venues/cinema.ts)
- Tap any seat to fly to it, then drag, pinch or use the arrow keys to look around
- The house lights fall when you sit, and the film lights the room
- A view score for every seat, from how wide the screen looks, how far off centre you are, and how much you look up
- Compare up to four seats by view and price
- A flat seat map that works by keyboard and screen reader, and takes over when a device has no 3D

- Accounts, seven cities, and a rolling week of films, cricket and football
- Showtimes by cinema and day, each opening the hall with that film on its screen

Booking isn't built yet. Taken seats are sample data. Every venue, team and film is fictional. Matches are listed but can't be opened until their stadiums are built.

## Run it

Needs Docker and Node 22 or newer.

```bash
docker compose up --build -d   # database and API
cd web
npm install
npm run dev
```

Then open http://localhost:3000. The first start fills the database with cities, films and a week of shows.

To run the tests:

```bash
cd web && npm test

docker compose exec db createdb -U standpoint standpoint_test
pip install -r api/requirements-dev.txt
DATABASE_URL=postgresql://standpoint:standpoint@localhost:5433/standpoint_test pytest api
```

## Accounts

Passwords are hashed with scrypt. The session is a random token in an HTTP-only cookie, and the database keeps only its hash. Eight wrong passwords for one email from one address pause sign-in for 15 minutes. Set `COOKIE_SECURE=1` when serving over HTTPS.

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

## What's next

1. ~~Cinema in 3D~~
2. Cinema booking: seat holds, test payments, QR tickets, live seat status
3. Cricket stadium: 20,000+ seats, with shade at match time
4. The rush: a waiting queue and a 5,000-buyer test, results published
5. Football stadium on the same engine
6. Launch

The full plan is in [PLAN.md](PLAN.md), and the design is in [docs/design.md](docs/design.md).

## How the view score works

It starts at 100. Points come off when the screen fills less than 36° or more than 55° of your view, when you sit off centre, and when the top of the screen is more than 20° above eye level. It is a rule of thumb, not a standard, and it doesn't account for a tall person in front of you. The code is in [web/lib/venue.ts](web/lib/venue.ts).

## Built with

Next.js, FastAPI, Postgres, React Three Fiber, three.js, Blender, Tailwind CSS, Vitest. The typeface is Anek, by Ek Type.
