# Standpoint

See the view from your seat before you book it.

Standpoint is a seat-booking platform for Indian venues: cinemas first, then cricket and football stadiums. You sit in any seat in 3D, compare a few, and pick. The booking engine being built behind it has one job: never sell the same seat twice, even when thousands of people want it at once.

![The cinema hall in 3D, with free and taken seats](docs/images/hall.png)

![The view from seat H11](docs/images/seat-view.png)

## What works today

- A 243-seat cinema hall, generated from [one config file](web/venues/cinema.ts)
- Tap any seat to fly to it, then drag or use the arrow keys to look around
- A view score for every seat, from how wide the screen looks, how far off centre you are, and how much you look up
- Compare up to four seats by view and price
- A flat seat map that works by keyboard and screen reader, and takes over when a device has no 3D

Booking isn't built yet. Taken seats are sample data, and the venue and film are fictional.

## Run it

Needs Node 22 or newer.

```bash
cd web
npm install
npm run dev
```

Then open http://localhost:3000. Run the tests with `npm test`.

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

Next.js, React Three Fiber, three.js, Tailwind CSS, Vitest.
