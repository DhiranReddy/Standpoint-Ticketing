# Standpoint plan

> Working file. It gets removed before launch.

**Goal:** a seat-booking platform for Indian venues where you see the view from any seat in 3D, then buy it in a sale that never sells one seat twice.

**Status:** weeks 1, 2, 4 and 5 of 6 are done. What's left of week 3 is the phone frame rate, then week 6 is the launch. The goals, limits and booking rules are in [docs/design.md](docs/design.md).

## Week 1: cinema in 3D (done)

- [x] Venue engine that builds a hall from a config file
- [x] 243-seat hall with Silver, Gold and Recliner
- [x] Fly to any seat and look around
- [x] View score, and compare up to four seats
- [x] Flat seat map for keyboards, screen readers and devices without 3D

Details: [docs/plan-week-1-cinema.md](docs/plan-week-1-cinema.md)

## Second pass: make it look real (done)

- [x] Modelled seats, walls, steps, ceiling, curtains and lamps in Blender instead of plain blocks
- [x] Light traced once in Blender and stored, so phones only have to look it up
- [x] The film is a rendered shot, and its colour lights the room
- [x] Taken seats fold up, as in a real hall
- [x] On phones the first tap moves closer, the second tap picks the seat
- [x] The side panel is now a ticket, on coloured paper by class
- [x] Language, format, certificate and show time are on the page

## Getting to a seat (done)

- [x] Sign up, sign in and sign out, with "Look around first" for people who only want to browse
- [x] Seven cities, on railway station boards in their own scripts
- [x] Films, cricket and football in all seven cities
- [x] Showtimes for the next seven days, by cinema; shows that have started drop off
- [x] Picking a time opens the hall for that show, with its film on the screen
- [x] FastAPI and Postgres behind it, with tests

## Real films (done)

- [x] Films in Indian theatres now, from TMDB, with the made-up ones when there's no key or no answer
- [x] Their pictures on the hall's screen, lighting the room
- [x] "Play trailer" from a seat, in YouTube's own player
- [x] Every film now in theatres, in every city, with the city's own language first and a language filter

## Still to improve

- [x] Recount Delhi cricket and Hyderabad football from satellite views and photos
- [ ] Delhi cricket is still at least 19% short of the published figures, which disagree with each other
- [ ] Every cinema uses the same hall model
- [ ] Forgotten passwords: needs an email service, so it waits for launch

- [ ] Add the TMDB logo to the credit under the listings, as their terms ask, before launch
- [ ] Try a payment with real Razorpay test keys; so far only tools/fake_razorpay.py has been used
- [ ] Measure the frame rate on a real mid-range Android phone
- [ ] Count the people in front of you in the view score
- [ ] Add feedback from trying it out here

## Week 2: cinema booking (done)

- [x] Tables for seats, holds, orders and tickets
- [x] Ask people to sign in when they hold a seat, then bring them back to it
- [x] Test first: many buyers grab one seat, exactly one gets it
- [x] Hold up to ten seats for 5 minutes, all or none
- [x] Razorpay test payment, confirmed by signed webhook; repeats change nothing
- [x] Automatic refund when payment lands after the hold is lost
- [x] Signed QR ticket that works once
- [x] Live seat status in the hall, replacing the sample data

## Week 3: cricket stadium

- [x] Oval bowl shape in the venue engine, 20,000+ seats
- [x] Bengaluru, 34,407 seats, laid out from public maps, plans and photos
- [x] Hyderabad, Chennai, Mumbai, Delhi, Kolkata and Kochi
- [x] Realistic look: concrete, roofs, boards, floodlights, and the real streets around each ground
- [ ] Stay above 30 frames per second on a mid-range Android phone
- [x] Distance to the pitch, and shade at match time from sun position and roof
- [x] Stand, then block, then seat navigation
- [x] Opening a stand shows all of it, and opening a block shows every row

Sources and estimates for each ground: [docs/grounds.md](docs/grounds.md)

## Week 4: the rush (done)

- [x] Waiting queue in arrival order with a visible position
- [x] 5,000 simulated buyers on one match with k6
- [x] Pass: no seat sold twice, and 95% of holds answered within 300 ms
- [x] Publish the results, including what broke: [docs/rush.md](docs/rush.md)

## Week 5: football stadium

- [x] Long bowl shape, straight sides and round ends, on the same engine
- [x] All seven football grounds

## Week 6: launch

- [ ] Deploy the site and the API
- [ ] README with the test results, and a demo video
- [ ] Replace the placeholder film if a better one turns up
- [ ] Remove this file and the week plans

## After launch, only if the rest works

- AI seat search: "two seats under ₹3,000 in the shade"
- Kabaddi and badminton arenas, then auditoriums, then concerts with standing areas

If time runs short, football goes first. The load test stays.
