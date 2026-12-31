# Standpoint design

Standpoint is a seat-booking platform for Indian venues. You see the view from any seat in 3D, then buy it in a sale that never sells one seat twice. It is a portfolio project. Venues and teams are real; showtimes, fixtures and prices are made up, and payments are tests. Films can be real, from TMDB.

## Done means

- 5,000 simulated buyers rush one match and no seat sells twice
- 95% of seat holds answer within 300 ms in that test
- A 20,000-seat stadium stays above 30 frames per second on a mid-range Android phone
- Adding a venue of an existing shape needs a new config file and no new code

## Not in this version

Real sales or money, resale, venue or team logos, data scraped from other ticketing sites, native apps.

## Booking rules

- Postgres decides who holds a seat, in one atomic update. Nothing else does.
- Asking for several seats gives all of them or none. Ten seats per account per event, where each showing of a film counts as its own event.
- Holds expire after 5 minutes. An expired hold can be taken at once, even if clean-up is late.
- Payment is confirmed by the provider: its signed webhook, or its signed receipt checked with the provider. Never by the browser's word. Repeats change nothing.
- If payment lands after the hold expired and the seat is gone, the buyer is refunded.
- A whole booking can be cancelled until two hours before the start, unless one of its tickets has been used. The seats are free at once, and the full amount goes back. If the payment provider is down, the refund is tried again every five minutes.
- Deleting an account erases the name, email and city, and keeps the payments. It's refused while there are tickets for something that hasn't started. A payment that lands afterwards is refunded.
- When a sale is busy, buyers queue in arrival order.
- Some seats are taken from the start, chosen by a sum the site and the API share. The API refuses them like any sold seat.
- QR tickets are signed and work once.

## Stack

Next.js, React Three Fiber, FastAPI, Postgres, Razorpay test mode, k6, and a separate auth service. The waiting line was going to use Redis, but Postgres turned out to be [fast enough](rush.md).

## Build order

1. Cinema in 3D: venue engine, seat view, 2D map
2. Cinema booking: holds, test payment, QR ticket, live seat status
3. Cricket stadium: 20,000+ seats, shade, phone performance
4. The rush: waiting queue, 5,000-buyer test, published results
5. Football stadium: new shape, event listing by city
6. Launch: deploy, README with results, demo video
