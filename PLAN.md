# Standpoint plan

> Working file. It gets removed before launch.

**Goal:** a seat-booking platform for Indian venues where you see the view from any seat in 3D, then buy it in a sale that never sells one seat twice.

**Status:** week 1 of 6 is done. The goals, limits and booking rules are in [docs/design.md](docs/design.md).

## Week 1: cinema in 3D (done)

- [x] Venue engine that builds a hall from a config file
- [x] 243-seat hall with Silver, Gold and Recliner
- [x] Fly to any seat and look around
- [x] View score, and compare up to four seats
- [x] Flat seat map for keyboards, screen readers and devices without 3D

Details: [docs/plan-week-1-cinema.md](docs/plan-week-1-cinema.md)

## Improvements to the first version

- [ ] Measure the frame rate on a real mid-range Android phone
- [ ] Zoom to a section first on phones, where seats are only a few pixels wide
- [ ] Count the people in front of you in the view score
- [ ] Use the empty space in the side panel before a seat is picked
- [ ] Give seats, walls and floor more realistic materials and lighting
- [ ] Show show time, language and format (2D, 3D, IMAX-style) in the header
- [ ] Add feedback from trying it out here

## Week 2: cinema booking

- [ ] FastAPI service with Postgres; seats, holds, orders and tickets
- [ ] Test first: many buyers grab one seat, exactly one gets it
- [ ] Hold up to four seats for 5 minutes, all or none
- [ ] Razorpay test payment, confirmed by signed webhook; repeats change nothing
- [ ] Automatic refund when payment lands after the hold is lost
- [ ] Signed QR ticket that works once
- [ ] Live seat status in the hall, replacing the sample data

## Week 3: cricket stadium

- [ ] Oval bowl shape in the venue engine, 20,000+ seats
- [ ] Stay above 30 frames per second on a mid-range Android phone
- [ ] Distance to the pitch, and shade at match time from sun position and roof
- [ ] Stand, then block, then seat navigation

## Week 4: the rush

- [ ] Waiting queue in arrival order with a visible position
- [ ] 5,000 simulated buyers on one match with k6
- [ ] Pass: no seat sold twice, and 95% of holds answered within 300 ms
- [ ] Publish the results, including what broke

## Week 5: football stadium

- [ ] Rectangular bowl shape on the same engine
- [ ] Pick a city, then a film or match

## Week 6: launch

- [ ] Deploy the site and the API
- [ ] README with the test results, and a demo video
- [ ] Remove this file and the week plans

## After launch, only if the rest works

- AI seat search: "two seats under ₹3,000 in the shade"
- Kabaddi and badminton arenas, then auditoriums, then concerts with standing areas

If time runs short, football goes first. The load test stays.
