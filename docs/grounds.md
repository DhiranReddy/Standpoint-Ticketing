# The fourteen grounds

Each city has a cricket and a football ground. Their shapes follow real stadiums, as far as public sources show them. Their names are fictional. This page says what was measured, what was read off plans and photos, and what is a guess.

No official row-by-row plan is public for any of them. So a row and seat number here will not match the one printed on a real ticket.

## How each part was found

| Part | How | How far to trust it |
|---|---|---|
| Place, outline, field, direction | Measured from [OpenStreetMap](https://www.openstreetmap.org/copyright) (© contributors, ODbL) and satellite pictures at a known scale | Within a few metres, and about 3° |
| Which stands exist, their order, and which tier each is on | Public seating plans, ticket plans and photos, listed below | Good, except where a ground's notes say otherwise |
| Where roofs start and stop | Satellite pictures and photos | Good |
| Seat colours | Photos | Mostly good; some blocks are guesses |
| Nearby roads, buildings, water and parks | OpenStreetMap. Buildings with no mapped height get a typical one, and most trees are scattered inside mapped green areas | Real layout, approximate heights |
| Heights of tiers, number and depth of rows, seat numbers | Counted from photos where rows show, then fitted to the outline | **Estimated** |
| Floodlight positions and heights | Map or photos where visible | **Partly estimated** |
| Prices | Ours | **Made up** |

Minutes of shade come from the real position of the sun, but depend on the estimated heights, so they are approximate too.

## Seats, against published figures

Published figures are from each stadium's Wikipedia page, read on 31 December 2026, except Bengaluru cricket. They often disagree with other sources and with the number let in on a match day.

| Ground here | Follows | Seats here | Published | Difference |
|---|---|---|---|---|
| Bengaluru cricket | M. Chinnaswamy Stadium | 34,407 | 33,800 ([gate map page](https://pitchvaani.com/ground-stories/m-chinnaswamy-stadium-seating-arrangement.html)) | +2% |
| Hyderabad cricket | Rajiv Gandhi International | 40,919 | [39,200 for matches, 55,000 by design](https://en.wikipedia.org/wiki/Rajiv_Gandhi_International_Cricket_Stadium) | +4% |
| Chennai cricket | M. A. Chidambaram Stadium | 34,625 | [38,200](https://en.wikipedia.org/wiki/M._A._Chidambaram_Stadium) | -9% |
| Mumbai cricket | Wankhede Stadium | 30,599 | [33,100](https://en.wikipedia.org/wiki/Wankhede_Stadium) | -8% |
| Delhi cricket | Arun Jaitley Stadium | 27,131 | [41,000](https://en.wikipedia.org/wiki/Arun_Jaitley_Cricket_Stadium) | -34% |
| Kolkata cricket | Eden Gardens | 60,554 | [68,000](https://en.wikipedia.org/wiki/Eden_Gardens) | -11% |
| Kochi cricket and football | Jawaharlal Nehru Stadium, Kochi | 40,473 | [41,000](https://en.wikipedia.org/wiki/Jawaharlal_Nehru_Stadium_(Kochi)) | -1% |
| Bengaluru football | Sree Kanteerava Stadium | 26,632 | [25,810](https://en.wikipedia.org/wiki/Sree_Kanteerava_Stadium) | +3% |
| Hyderabad football | G. M. C. Balayogi Stadium | 28,534 | [18,000](https://en.wikipedia.org/wiki/G._M._C._Balayogi_Athletic_Stadium) | +59% |
| Chennai football | Jawaharlal Nehru Stadium, Chennai | 43,510 | [40,000](https://en.wikipedia.org/wiki/Jawaharlal_Nehru_Stadium_(Chennai)) | +9% |
| Mumbai football | Mumbai Football Arena | 6,490 | [7,000](https://en.wikipedia.org/wiki/Mumbai_Football_Arena) | -7% |
| Delhi football | Jawaharlal Nehru Stadium, Delhi | 58,240 | [60,254](https://en.wikipedia.org/wiki/Jawaharlal_Nehru_Stadium,_Delhi) | -3% |
| Kolkata football | Salt Lake Stadium | 67,519 | [68,000](https://en.wikipedia.org/wiki/Salt_Lake_Stadium) | -1% |

**The two that don't fit:** Delhi cricket has about a third fewer seats than published, so its stands must be deeper or taller than we drew them. Hyderabad football has over half as many again as published, so its rows are probably too many or too tightly packed. Both keep the measured outline.

## Ground by ground

Numbers in the second column are OpenStreetMap way ids.

| Ground | Outline | Stands and photos from | Least certain |
|---|---|---|---|
| Bengaluru cricket | [28126916](https://www.openstreetmap.org/way/28126916) | [Royal Challengers' seating plan and photos](https://shop.royalchallengers.com/ticket/standview) | Rows per stand. More in [the week 3 notes](plan-week-3-cricket.md) |
| Hyderabad cricket | [121391182](https://www.openstreetmap.org/way/121391182) | Fan and ticket plans, the state association's photos | Row counts |
| Chennai cricket | [29267109](https://www.openstreetmap.org/way/29267109) | Published plan with seat counts, photos | Row counts in the new stands |
| Mumbai cricket | [511774445](https://www.openstreetmap.org/way/511774445) | Press seating plans, aerial photos | Heights of the levels |
| Delhi cricket | [464253925](https://www.openstreetmap.org/way/464253925) and its stands | Ticket plans, drone video | Seat total, see above |
| Kolkata cricket | [260798698](https://www.openstreetmap.org/way/260798698) | Block maps, drone video, aerial photos | Block edges, moved a few degrees to meet the roofs |
| Kochi, both | [37768684](https://www.openstreetmap.org/way/37768684), [363018492](https://www.openstreetmap.org/way/363018492) | Kerala Blasters' ticket page, StadiumDB | Upper tier rows |
| Bengaluru football | Satellite | Bengaluru FC's seating page, BookMyShow | Outline, good to about 5 m |
| Hyderabad football | [116087827](https://www.openstreetmap.org/way/116087827), [665330878](https://www.openstreetmap.org/way/665330878) | Hyderabad FC ticket plan, aerial photos | Seat total, and which long side is the VIP one (we assumed west) |
| Chennai football | [1241304916](https://www.openstreetmap.org/way/1241304916) | Ticket plan, aerial photos | Which side block A is on (we assumed west) |
| Mumbai football | [74865707](https://www.openstreetmap.org/way/74865707), [27055029](https://www.openstreetmap.org/way/27055029) | Mumbai City FC's guides | Order of the stand names |
| Delhi football | [243329149](https://www.openstreetmap.org/way/243329149) | The roof architects gmp, Punjab FC's gate map | Row counts |
| Kolkata football | [28223030](https://www.openstreetmap.org/way/28223030) | Mohun Bagan's ticket plan, photos | Heights of the three tiers |

Photos were only looked at. None is copied into this project.

## Changing a ground

`tools/grounds.py` writes every ground's file in `web/venues` except Bengaluru cricket, which is edited by hand. `tools/around.py` fetches the surroundings from OpenStreetMap into `web/public/venues/around`.

```bash
api/.venv/bin/python tools/grounds.py
python3 tools/around.py kochi-cricket
```

The tests in `web/lib/stadium.test.ts` check every ground: no two seats share a space, no seat is on the field or outside the wall, and there is headroom under every tier and roof.
