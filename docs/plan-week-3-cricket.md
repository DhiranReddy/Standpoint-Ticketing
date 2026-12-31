# Week 3: cricket stadium

> Working file. It gets removed before launch.

**Goal:** the seats, stands, tiers and roofs of each city's ground follow the real one as closely as public sources allow. Anything we had to estimate is marked as an estimate, here and on the page. The venue keeps its fictional name, as docs/design.md asks.

**Approach:** one config file per ground, read by both the web app and the API. The alternative was to open only grounds with an official row-by-row plan; none is public, so no ground would ever open.

**Order:** Bengaluru first, then the other cricket grounds, then football. A ground with too little evidence stays closed.

## Bengaluru: Garden City Oval, laid out like the M. Chinnaswamy Stadium

| What | Where it comes from |
|---|---|
| Centre, playing area (69.5 m radius), outer wall (about 106 m), four floodlight masts | [OpenStreetMap](https://www.openstreetmap.org/way/28126916), © OpenStreetMap contributors, ODbL |
| Stand names, order, and which sit on the upper tier | [Royal Challengers' 2026 seating plan](https://shop.royalchallengers.com/ticket/standview), checked against the state association's October 2026 [gate map](https://pitchvaani.com/ground-stories/m-chinnaswamy-stadium-seating-arrangement.html) |
| Where the roofs start and stop, and the angle of the pitch | Aerial view, measured from the mapped centre, good to about 3° |
| Yellow and red seats below, blue above, columns at the aisles, walkways, lounges behind D, concrete floors of the pavilion | The club's own photo from each stand |
| Lettered rows, 32 seats to a block, row O just behind the walkway in the platinum lounge | Row tags readable in the same photos |
| 33,800 seats | The cricket board's venue profile, as quoted by the gate map page. Other sources say 32,000 to 40,000 |

**Estimated:** rows in each stand (counted from photos where they show, then fitted to 33,800), heights, and so the exact seat numbers and minutes of shade. Prices are ours.

## Steps

- [x] Config, seat builder, view score, sun and shade, with tests
- [x] API: seats, prices and sales for a stadium
- [x] 3D bowl: overview, then block, then seat
- [x] Flat plan with the same steps for keyboards and devices without 3D
- [x] Checked against the photos, on desktop and at phone width
- [ ] Frame rate on a real mid-range Android phone (about 48 a second for the whole ground on a laptop)
- [x] The other six cricket grounds, and the football ones: see [grounds.md](grounds.md)
