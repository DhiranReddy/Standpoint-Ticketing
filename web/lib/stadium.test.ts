import { expect, test } from "vitest";
import { STADIUMS } from "@/venues/stadiums";
import { blocksIn, buildStadium, ceilingAt, columns, flat, frame, lap, litAt, nearest, opening, outward, place, roofAt, shadeFor, sunAt, viewOf, wallsOf, within, type Stadium } from "./stadium";

const blr = STADIUMS["bengaluru-cricket"];
const seats = buildStadium(blr);
const from = (code: string) => seats.filter((s) => s.stand === code);
const mid = <T,>(a: T[]) => a[Math.floor(a.length / 2)];

test.each(Object.values(STADIUMS))("$id has the number of seats its config promises, each named once", (s) => {
  const all = buildStadium(s);
  expect(all).toHaveLength(s.seats);
  expect(new Set(all.map((x) => x.id)).size).toBe(s.seats);
});

test("bengaluru is within 2% of the cricket board's 33,800", () => {
  expect(Math.abs(seats.length - 33800) / 33800).toBeLessThan(0.02);
});

test.each(Object.values(STADIUMS))("$id: nobody shares a space, sits on the field, or outside the wall", (s) => {
  const all = buildStadium(s);
  for (const x of all) {
    const { r } = flat(s, x.x, x.z);
    expect(r).toBeGreaterThan(s.field.radius);
    expect(r).toBeLessThan(s.wall.radius);
  }
  const rows = Map.groupBy(all, (x) => `${x.stand}-${x.block}-${x.row}`);
  for (const row of rows.values())
    for (let i = 1; i < row.length; i++) expect(Math.hypot(row[i].x - row[i - 1].x, row[i].z - row[i - 1].z)).toBeGreaterThan(s.seatWidth - 0.01);
}, 30_000); // up to 67,000 seats, on a busy machine

test("stands are where the map says: C north, P1 south, H east, A north-west", () => {
  const c = mid(from("C")), p = mid(from("P1")), h = mid(from("H")), a = mid(from("A"));
  expect(c.z).toBeLessThan(-60);
  expect(p.z).toBeGreaterThan(60);
  expect(h.x).toBeGreaterThan(60);
  expect(a.x).toBeLessThan(0);
  expect(a.z).toBeLessThan(0);
});

test("facing the field, seat 1 is on the left", () => {
  const row = from("P1").filter((s) => s.block === 1 && s.row === "A");
  // The south stand looks north, so left is west.
  expect(row[0].x).toBeLessThan(row.at(-1)!.x);
});

test("the sun is where an almanac says", () => {
  // Bengaluru, 21 March 2027: overhead near 12:28 pm, and due west and low by 6 pm.
  const noon = sunAt(new Date("2027-03-21T12:28:00+05:30"), 12.98, 77.6);
  expect(noon.height).toBeGreaterThan(76);
  expect(noon.height).toBeLessThan(78);
  const evening = sunAt(new Date("2027-03-21T18:00:00+05:30"), 12.98, 77.6);
  expect(evening.height).toBeGreaterThan(4);
  expect(evening.height).toBeLessThan(9);
  expect(Math.abs(evening.from - 270)).toBeLessThan(3);
  expect(sunAt(new Date("2027-03-21T20:00:00+05:30"), 12.98, 77.6).height).toBeLessThan(0);
});

test("the afternoon sun reaches the open east side and not the covered west", () => {
  const at = new Date("2027-01-15T15:30:00+05:30");
  const front = (code: string) => mid(from(code).filter((s) => s.row === "C"));
  expect(litAt(front("F"), blr, at)).toBe(true);
  expect(litAt(front("D"), blr, at)).toBe(false);
  // Under the upper tier and the roof.
  expect(litAt(mid(from("H").filter((s) => s.row === "N")), blr, at)).toBe(false);
  expect(litAt(front("F"), blr, new Date("2027-01-15T19:30:00+05:30"))).toBe(false);
});

test("shade says when the sun leaves", () => {
  const start = new Date("2027-01-15T15:30:00+05:30");
  const front = mid(from("F").filter((s) => s.row === "C"));
  expect(shadeFor(front, blr, start)).toMatch(/^In the sun until \d:\d\d pm/);
  // The west side has its back to the evening sun, but low sun gets under the east roof.
  expect(shadeFor(mid(from("D").filter((s) => s.row === "N")), blr, start)).toBe("In the shade all match.");
  expect(shadeFor(mid(from("H").filter((s) => s.row === "N")), blr, start)).toMatch(/^In the sun from 5:\d\d pm/);
  expect(shadeFor(front, blr, new Date("2027-01-15T19:30:00+05:30"))).toBe("Under the floodlights.");
});

test("the view prefers seats behind the bowler, and warns about columns", () => {
  const behind = viewOf(mid(from("P2")), blr), side = viewOf(mid(from("D")), blr);
  expect(behind.score).toBeGreaterThan(side.score);
  for (const s of seats) {
    const v = viewOf(s, blr);
    expect(v.score).toBeGreaterThanOrEqual(0);
    expect(v.score).toBeLessThanOrEqual(100);
  }
  // A seat straight behind a column has it in the way; most seats don't.
  expect(columns(blr).length).toBeGreaterThan(30);
  const blocked = seats.filter((s) => viewOf(s, blr).column).length / seats.length;
  expect(blocked).toBeGreaterThan(0.01);
  expect(blocked).toBeLessThan(0.2);
});

test("the sun never slips between two steps of a sloping roof", () => {
  // Under the west roof with the sun behind it: the only light would be a leak.
  const seat = seats.find((x) => x.id === "B-1-F10")!;
  expect(shadeFor(seat, blr, new Date("2027-01-09T15:30:00+05:30"))).toBe("In the shade all match.");
});

test("shade gives the longest spell of sun, not a stray minute later on", () => {
  // Seat H1 loses the sun at 4:45, then gets a few minutes more under the far roof near 6 pm.
  expect(shadeFor(seats.find((x) => x.id === "M4-2-H1")!, blr, new Date("2027-01-09T15:30:00+05:30"))).toBe("In the sun until 4:45 pm.");
});

const oval: Stadium = { ...blr, id: "oval", stretch: { along: 30, by: 25 } };

test("a long ground has straight sides and round ends, keeps its rows apart, and maps back to where it came from", () => {
  const end = place(oval, 30, 70), side = place(oval, 120, 70);
  expect(Math.hypot(end.x, end.z)).toBeCloseTo(95);
  expect(Math.hypot(side.x, side.z)).toBeCloseTo(70);
  // Along a side, the way out doesn't turn.
  expect(outward(oval, 117)).toBeCloseTo(120);
  expect(outward(oval, 123)).toBeCloseTo(120);
  for (let b = 0; b < 360; b += 7) {
    const [p, q] = [place(oval, b, 60), place(oval, b, 105)];
    expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeCloseTo(45);
    for (const r of [5, 60, 72.5, 105]) {
      const p = place(oval, b, r), back = flat(oval, p.x, p.z);
      expect(back.r).toBeCloseTo(r, 5);
      expect(Math.cos((back.bearing - b) * Math.PI / 180)).toBeCloseTo(1, 8);
    }
  }
});

test("seats on a long ground don't overlap, even where a side meets an end", () => {
  const rows = Map.groupBy(buildStadium(oval), (x) => `${x.stand}-${x.block}-${x.row}`);
  for (const row of rows.values())
    for (let i = 1; i < row.length; i++) {
      const gap = Math.hypot(row[i].x - row[i - 1].x, row[i].z - row[i - 1].z);
      expect(gap).toBeGreaterThan(oval.seatWidth * 0.99);
      expect(gap).toBeLessThan(oval.seatWidth * 1.01);
    }
});

test("the outer wall follows the back of each stand, and stops where there are no stands", () => {
  const part: Stadium = { ...blr, stands: blr.stands.filter((t) => ["C", "GT", "D"].includes(t.code)) };
  const walls = wallsOf(part);
  const at = (b: number) => walls.find((w) => b >= w.from && b <= w.to);
  // C is under the Grand Terrace, so the wall is behind the terrace. D is on its own.
  expect(at(10)!.r).toBeGreaterThan(at(280)!.r + 5);
  expect(at(10)!.tall).toBeGreaterThan(at(280)!.tall);
  expect(at(150)).toBeUndefined();
});

/** Where a spot lands in the window: 1 is the edge, for a window `wide` times as wide as it is tall. */
function inWindow(v: ReturnType<typeof frame>, wide: number, p: { x: number; y: number; z: number }) {
  const [dx, dy, dz] = [v.aim.x - v.eye.x, v.aim.y - v.eye.y, v.aim.z - v.eye.z];
  const level = Math.hypot(dx, dz);
  const [px, py, pz] = [p.x - v.eye.x, p.y - v.eye.y, p.z - v.eye.z];
  const on = (px * dx + pz * dz) / level;
  const [tilt, right] = [Math.atan2(dy, level), (px * -dz + pz * dx) / level];
  const ahead = on * Math.cos(tilt) + py * Math.sin(tilt);
  const edge = ahead * Math.tan((v.across / 2) * (Math.PI / 180));
  const up = ((py * Math.cos(tilt) - on * Math.sin(tilt)) / edge) * wide;
  return { x: Math.abs(right) / edge, y: up, ahead };
}

test.each(Object.values(STADIUMS))("$id: opening a stand shows all of it, and opening a block shows every row", (s) => {
  const all = Map.groupBy(buildStadium(s), (x) => x.stand);
  for (const stand of s.stands) {
    const mine = all.get(stand.code)!;
    const n = blocksIn(s, stand);
    for (const wide of [1.6, 0.6])
      for (const block of [undefined, 1, Math.ceil(n / 2)]) {
        const name = `${stand.code} block ${block ?? "all"} at ${wide}`;
        const v = frame(s, stand, wide, block);
        // Over the grass, so never inside another stand.
        expect(flat(s, v.eye.x, v.eye.z).r, name).toBeLessThan(s.field.radius);
        expect(v.eye.y, name).toBeGreaterThan(1.5);
        const seen = block ? mine.filter((x) => x.block === block) : mine;
        for (const x of seen) {
          const at = inWindow(v, wide, { x: x.x, y: x.y + 0.6, z: x.z });
          expect(at.ahead, name).toBeGreaterThan(0);
          expect(Math.max(at.x, -at.y), `${name}: ${x.id} is out of the picture`).toBeLessThan(1);
          expect(at.y, `${name}: ${x.id} is under the title`).toBeLessThan(0.76);
        }
        // Roofs and the tiers above don't cover the middle of it.
        const x = mid(seen);
        for (let t = 0; t <= 1; t += 0.01) {
          const [px, py, pz] = [v.eye.x + (x.x - v.eye.x) * t, v.eye.y + (x.y + 0.6 - v.eye.y) * t, v.eye.z + (x.z - v.eye.z) * t];
          const { bearing, r } = flat(s, px, pz);
          const top = ceilingAt(s, bearing, r, x.y);
          if (top !== null) expect(py, `${name}: ${x.id} is hidden`).toBeLessThan(top);
        }
      }
  }
}, 60000);

test("rows deep under a roof see less of the sky than the front", () => {
  const [front, back] = [seats.find((x) => x.id === "F-2-A5")!, seats.find((x) => x.id === "F-2-U5")!];
  expect(opening(blr, front)).toBeGreaterThan(opening(blr, back) + 0.15);
  expect(opening(blr, back)).toBeGreaterThan(0);
  expect(opening(blr, front)).toBeLessThanOrEqual(1);
});

test("in football the best seats face the halfway line, not the goals", () => {
  const ball: Stadium = { ...blr, sport: "football", field: { ...blr.field, turn: 0 } };
  expect(viewOf(mid(from("H")), ball).score).toBeGreaterThan(viewOf(mid(from("P2")), ball).score);
});

test("each city has a cricket ground and a football ground, and Delhi has the race track", () => {
  const cities = ["bengaluru", "hyderabad", "chennai", "mumbai", "delhi", "kolkata", "kochi"];
  expect(Object.keys(STADIUMS).sort()).toEqual([...cities.flatMap((c) => [`${c}-cricket`, `${c}-football`]), "delhi-racing"].sort());
});

test.each(Object.values(STADIUMS))("$id: tiers and roofs leave headroom, and no stand runs into its neighbour", (s) => {
  for (const t of s.stands) {
    expect(t.to).toBeGreaterThan(t.from);
    for (const b of t.banks) {
      const rows = b.seats.reduce((n, [, k]) => n + k, 0);
      for (let i = 0; i < rows; i++)
        for (const at of [t.from + 0.5, (t.from + t.to) / 2, t.to - 0.5]) {
          const [r, y] = [b.r + i * b.pitch, b.y + i * b.rise];
          const top = roofAt(s, at, r);
          if (top !== null) expect(top - y, `${t.code} row ${i} under the roof`).toBeGreaterThan(1.9);
          for (const o of s.stands) {
            if (o === t || !within(at, o.from, o.to)) continue;
            const same = o.banks.some((q) => Math.abs(q.y - b.y) < 2 && Math.abs(q.r - b.r) < 2);
            expect(same, `${t.code} and ${o.code} are in the same place`).toBe(false);
            for (const q of o.banks) {
              const deep = q.seats.reduce((n, [, k]) => n + k, 0);
              if (q.y > b.y && r > q.r - 0.5 && r < q.r + deep * q.pitch) expect(q.y + Math.max(0, r - q.r) * (q.rise / q.pitch) - y, `${t.code} row ${i} under ${o.code}`).toBeGreaterThan(2);
            }
          }
        }
    }
  }
});

test("seats laid in panels change colour from block to block", () => {
  const j = buildStadium(STADIUMS["kolkata-cricket"]).filter((x) => x.stand === "J");
  const of = (block: number) => new Set(j.filter((x) => x.block === block).map((x) => x.colour));
  expect([...of(1), ...of(2), ...of(3)]).toEqual(["mint", "cream", "mint"]);
});

test("a stand on the map's east side is in the east, on long grounds too", () => {
  for (const [id, code] of [["kolkata-football", "C1"], ["kochi-football", "C2"], ["chennai-football", "EL"], ["delhi-football", "E1L"], ["bengaluru-football", "EM"], ["mumbai-football", "L"]]) {
    const all = buildStadium(STADIUMS[id]).filter((x) => x.stand === code);
    expect(mid(all).x, `${id} ${code}`).toBeGreaterThan(35);
  }
});

// ---- The race track ----

const buddh = STADIUMS["delhi-racing"];

test("the track is the length Formula 1 gives for it", () => {
  // 5.125 km, and ours comes from a map.
  expect(Math.abs(lap(buddh).length - 5125)).toBeLessThan(25);
});

test("every stand at the track is where it was measured, faces the track and touches no other", () => {
  for (const [code, seats] of Map.groupBy(buildStadium(buddh), (x) => x.stand)) {
    const stand = buddh.stands.find((t) => t.code === code)!;
    for (const x of seats) {
      const at = flat(buddh, x.x, x.z);
      expect(within(at.bearing, stand.from - 0.01, stand.to + 0.01), x.id).toBe(true);
    }
    const [front, back] = [seats[0], seats.at(-1)!];
    expect(nearest(buddh, front.x, front.z).away).toBeGreaterThan(15);
    expect(nearest(buddh, front.x, front.z).away).toBeLessThan(75);
    // Straight behind a front seat you are further from the track.
    const out = front.bearing * (Math.PI / 180);
    expect(nearest(buddh, front.x + 15 * Math.sin(out), front.z - 15 * Math.cos(out)).away, code).toBeGreaterThan(nearest(buddh, front.x, front.z).away);
    expect(back.y).toBeGreaterThan(front.y);
  }
});

test("a seat at the track says how near the cars pass and how much track it sees", () => {
  const all = buildStadium(buddh);
  const main = all.filter((x) => x.stand === "MU")[4000];
  const v = viewOf(main, buddh);
  expect(v.distance).toBeGreaterThan(40);
  expect(v.distance).toBeLessThan(80);
  expect(v.track).toBeGreaterThan(400);
  const scores = all.filter((_, i) => i % 50 === 0).map((x) => viewOf(x, buddh).score);
  expect(Math.min(...scores)).toBeGreaterThanOrEqual(0);
  expect(Math.max(...scores)).toBeLessThanOrEqual(100);
  expect(Math.max(...scores) - Math.min(...scores)).toBeGreaterThan(20);
  expect(shadeFor(main, buddh, new Date("2027-01-10T15:00:00+05:30"))).toMatch(/shade all race|In the sun/);
});

test("the whole of each trackside stand fits in the picture", () => {
  for (const stand of buddh.stands) {
    const { eye, across } = frame(buddh, stand, 1.6);
    expect(across, stand.code).toBeLessThan(75);
    expect(eye.y).toBeGreaterThan(2);
  }
});

test("a front railing across the view costs a seat points, and the row behind it less", () => {
  const at = (id: string) => viewOf(seats.find((s) => s.id === id)!, blr);
  const [first, second, last] = [at("P2-1-A5"), at("P2-1-B5"), at("P2-1-H5")];
  expect(first.rail).toBe("field");
  expect(first.hidden).toBeGreaterThan(second.hidden);
  expect(second.hidden).toBeGreaterThan(last.hidden);
  expect(second.score).toBeGreaterThan(first.score);
  // The lowest tiers stand on the ground and have no railing.
  for (const s of from("P1")) expect(viewOf(s, blr).hidden).toBe(0);
});

test("high up, the railing of the front row can cover the pitch itself", () => {
  const all = Object.values(STADIUMS).filter((s) => s.sport === "cricket").flatMap((s) => buildStadium(s).filter((x) => x.row === "A" && x.number === 1).map((x) => viewOf(x, s)));
  expect(all.some((v) => v.rail === "pitch")).toBe(true);
  // Only where the line to the pitch really passes the bar, a metre up and half a metre in front.
  for (const v of all) if (v.rail === "pitch") expect(v.height / v.distance).toBeGreaterThan(0.11);
});
