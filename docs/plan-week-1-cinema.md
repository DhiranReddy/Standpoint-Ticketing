# Week 1 plan: the cinema in 3D

**Goal:** open a cinema hall, tap any seat, sit in it, and compare up to four seats.

**Limits:** no booking yet, so sold seats are sample data and the page says so. Sizes are in metres. The screen is at z = 0 and the audience looks towards -z.

## 1. Venue engine: `web/lib/venue.ts`

- [x] `buildSeats(hall: Hall): Seat[]` turns a config into seats with a position, row, number, class and price
- [x] `viewFrom(seat, hall): View` gives screen angle, off-centre angle, look-up angle, distance and a score from 0 to 100
- [x] Tests: seat count matches the config, ids are unique, seats mirror about the centre line, no two seats overlap, each row's eyes sit higher than the row in front, the centre beats the edge, the front row scores below the middle

## 2. Hall config: `web/venues/cinema.ts`

- [x] One fictional hall with Silver, Gold and Recliner sections. Data only.

## 3. 3D hall: `web/components/hall-3d.tsx`

- [x] One instanced mesh per seat type, coloured by status
- [x] Overview you can orbit, a flight into the seat, then drag or arrow keys to look around
- [x] House lights fall when you sit down
- [x] Reduced motion skips the flight

## 4. 2D map: `web/components/seat-map.tsx`

- [x] Real buttons, one tab stop, arrow keys to move, full spoken labels
- [x] Used automatically when WebGL is missing

## 5. Page: `web/components/seat-picker.tsx`

- [x] Seat details, add or remove, compare up to four, total in rupees

## 6. Second pass

The first version used plain boxes and live lights. The hall and seats are now modelled in `tools/hall.py` and lit in `tools/bake.py`. The web app plays that back through `web/lib/bake.ts` and `web/lib/shaders.ts`.

## Checks

`npm test`, `npm run lint`, `npm run build`, then a look at 390 px and 1440 px wide.
