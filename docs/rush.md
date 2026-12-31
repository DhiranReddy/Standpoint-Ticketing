# The rush: 5,000 buyers, one match

What happens when 5,000 people want seats for the same cricket match in the same half minute. Measured on 31 December 2026.

## Result

| Goal | Result |
|---|---|
| No seat sold twice | None in 11,049 sold |
| 95% of holds answered within 300 ms | 95% within 6 ms |
| People go in as they came | Nobody went in out of turn |
| Every seat paid for has exactly one ticket | Yes |
| No failed requests | None in 125,473 |

| | Half within | 95% within | 99% within | Slowest |
|---|---|---|---|---|
| Hold a seat | 3 ms | 6 ms | 20 ms | 163 ms |
| Ask the line | 1 ms | 3 ms | 15 ms | 235 ms |
| Load the seats | 1 ms | 3 ms | 10 ms | 160 ms |
| Time in line | 76 s | 163 s | 171 s | 174 s |

A second full run gave 7 ms for 95% of holds, a slowest hold of 435 ms, and again no failures and nothing sold twice.

These are times on one laptop, with the buyers, the API and the database all on it. There is no internet in between, so a real buyer would wait longer for each answer. What carries over is that the seats stay right and the servers have room to spare.

## What a simulated buyer does

They arrive at a random moment in the first 30 seconds, already signed in, and join the line. When it's their turn they look around for 3 to 9 seconds with the page open, then ask for one to four seats side by side. Everyone leans towards the same dear rows, so some are beaten to a seat and try again. Of those who get seats, about 88% pay, 7% change their mind and 5% close the page. One payment message in ten is sent twice, as Razorpay sometimes does.

Afterwards [the test](../tools/rush.py) counts the tickets people hold, seat by seat, straight from the database.

## How the line works

Up to 500 people choose seats at once. Everyone else gets a number, in the order they arrived, and goes in as others pay or leave. You keep your number if you reload or open a second tab. A turn lasts ten minutes. While you wait you can look around the ground and choose, but not hold.

Only holding a seat needs a turn, and Postgres still decides who gets each seat. If the line had a bug, people might go in out of order, but no seat could be sold twice.

The design said Redis would keep the line. It turned out not to need it: a place is one number, and Postgres answers in about a millisecond.

## What broke

1. **The API froze.** In the first full run 27,202 requests failed, and we stopped it after ten minutes. Each worker had 40 threads and 10 database connections. Once every thread was waiting for a connection, the requests that had one couldn't get a thread to finish. 150 people at once were enough to do it, so this was waiting to happen before the line existed. Now requests wait for a connection before they take a thread. [The test for it](../api/tests/test_line.py) went from 90 seconds to 0.2.
2. **The seat list got slow as seats sold.** Every open page asks which seats are gone every 3 seconds, and by the end that is 11,000 names. Building the list each time pushed 95% of holds out to 7.2 seconds. Each worker now builds it once a second and shares it. The list can be a second old, but a hold always checks the real seat.
3. **Payment messages were cut off.** 24 requests failed because the API closed quiet connections after 5 seconds, sometimes just as one was being used. It now keeps them for 75.
4. **One worker did most of the work.** With four workers sharing one port, a Mac hands most of the crowd to whichever answers first. One worker was swamped while the others sat idle, and 95% of holds still took 1.4 to 7.3 seconds. Each worker now has its own port and buyers are dealt out evenly, as a load balancer would. At the same time, people in line were told to refresh the seats every minute instead of every 15 seconds. The two changes went in together, so we can't say how much each one gave.

No run sold a seat twice, including the ones that broke.

## Is the line needed?

At this size, not for speed. With the line switched off, all 5,000 went straight in and 95% of holds were still answered within 8 ms. What changed is how often people lost out: 428 times someone picked a seat and found it had just gone, against 96 with the line. The line also caps the load however many people come, and 500 at once is cautious. `ROOM` changes it, and a higher number means shorter waits.

## What this doesn't show

- Signing in. The buyers have accounts and sessions already, because hashing 5,000 passwords is slow on purpose.
- The website's own server, or 5,000 browsers drawing a stadium. The buyers talk to the API.
- The real Razorpay. [A stand-in](../tools/fake_razorpay.py) plays its part.
- A restart during a sale. Each worker sets up its tables as it starts, and that briefly locks them, so start them all before a sale opens.

## Run it yourself

Needs [k6](https://k6.io), and takes about four minutes.

```bash
createdb standpoint_rush
api/.venv/bin/python tools/rush.py
```

It uses its own database and its own copy of the API, so it doesn't touch the site you're running. `--buyers 1500 --over 10 --sold 11000` tries the end of a sale in about a minute.
