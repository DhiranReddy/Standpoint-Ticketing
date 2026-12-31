import { EYE_HEIGHT, type Seat } from "./venue";

export type Colour = "yellow" | "red" | "blue" | "orange" | "green" | "mint" | "cream" | "grey" | "sky" | "navy";
/** Rows that rise together, from the front. */
export type Bank = { r: number; y: number; pitch: number; rise: number; seats: [Colour, number][] };
/** Angles are compass bearings from the middle of the field: 0 is north, 90 is east. */
export type Stand = { code: string; name: string; from: number; to: number; price: number; /** Colours that take turns from block to block, where the seats are laid in panels. */ panels?: Colour[]; banks: Bank[] };
export type Roof = { from: number; to: number; look: "pale" | "solar" | "concrete" | "fabric"; /** Colour of the sheets, if not the usual. */ tint?: string; /** Distance out and height, from the field edge back. */ line: [number, number][] };
export type Stadium = {
  id: string;
  name: string;
  sport: "cricket" | "football";
  /** How many seats the config makes. Tests on both sides check it. */
  seats: number;
  place: { lat: number; lon: number };
  seatWidth: number;
  aisle: number;
  blockWidth: number;
  /** Longer one way than the other: half the length of the straight sides, and the bearing they run along. Left out for a round ground. */
  stretch?: { along: number; by: number };
  field: { radius: number; rope: number; /** Which way the pitch points. */ turn: number; /** Football: length and width. */ pitch?: [number, number]; /** A running track: length of the straights, and radius of the bends to the inner lane. */ track?: [number, number] };
  /** Nothing in the stadium is further out than this. */
  wall: { radius: number };
  /** Paint on the roof trusses and the floodlight towers. */
  steel?: string;
  mast?: string;
  stands: Stand[];
  roofs: Roof[];
  /** Height that clears every roof, if over 30 metres. */
  top?: number;
  /** Floodlights: x, z, height. */
  masts: [number, number, number][];
};

/** x is east, z is south, y is up, and the middle of the field is at zero. */
export type StadiumSeat = Seat & { stand: string; block: number; /** The way out from the field, square to the row. */ bearing: number; colour: Colour };

export const RAD = Math.PI / 180;
const letters = (i: number) => (i < 26 ? "" : "A") + String.fromCharCode(65 + (i % 26));

type Shape = Pick<Stadium, "stretch"> & { field?: { radius: number } };

/** A long ground is two half circles joined by straight sides. Each quarter of it is 90 of our degrees: `bend` of them go round the end, the rest along the side. */
function shape(s: Shape) {
  const { along, by } = s.stretch!;
  const arc = (Math.PI / 2) * s.field!.radius;
  const bend = (90 * arc) / (arc + by);
  return { along, by, bend, side: by / (90 - bend) };
}

/** Which quarter an angle is in: how far from the nearest end, and which end and side. */
function quarter(bearing: number, along: number) {
  const t = ((((bearing - along) % 360) + 540) % 360) - 180;
  const off = Math.abs(t);
  return { f: off > 90 ? 180 - off : off, across: t < 0 ? -1 : 1, up: off > 90 ? -1 : 1 };
}

/** A spot in the bowl, as an angle and a distance out. On a long ground the angle runs evenly round the edge of the field. */
export function place(s: Shape, bearing: number, r: number) {
  if (!s.stretch) return { x: r * Math.sin(bearing * RAD), z: -r * Math.cos(bearing * RAD) };
  const { along, by, bend, side } = shape(s);
  const { f, across, up } = quarter(bearing, along);
  const turn = Math.min(1, f / bend) * 90 * RAD;
  const [w, l] = [across * r * Math.sin(turn), up * (f > bend ? (90 - f) * side : by + r * Math.cos(turn))];
  const a = along * RAD;
  return { x: l * Math.sin(a) + w * Math.cos(a), z: -l * Math.cos(a) + w * Math.sin(a) };
}

/** The other way round: which angle and distance out a spot is at. */
export function flat(s: Shape, x: number, z: number) {
  if (!s.stretch) return { bearing: bearingOf(x, z), r: Math.hypot(x, z) };
  const { along, by, bend, side } = shape(s);
  const a = along * RAD;
  const [w, l] = [x * Math.cos(a) + z * Math.sin(a), x * Math.sin(a) - z * Math.cos(a)];
  const past = Math.abs(l) - by;
  const f = past > 0 ? (Math.atan2(Math.abs(w), past) / RAD / 90) * bend : 90 - Math.abs(l) / side;
  return { bearing: (along + (w < 0 ? -1 : 1) * (l < 0 ? 180 - f : f) + 360) % 360, r: past > 0 ? Math.hypot(w, past) : Math.abs(w) };
}

/** Metres along a row at distance r, from the end of the ground round to an angle. The same sum as walk in api/catalogue.py. */
export function walk(s: Shape, bearing: number, r: number) {
  if (!s.stretch) return RAD * r * bearing;
  const { along, by, bend, side } = shape(s);
  const arc = (Math.PI / 2) * r;
  const t = bearing - along;
  const q = Math.floor(t / 90);
  const part = (f: number) => (f < bend ? (f / bend) * arc : arc + (f - bend) * side);
  return q % 2 ? (q + 1) * (arc + by) - part(90 * (q + 1) - t) : q * (arc + by) + part(t - 90 * q);
}

/** The angle that many metres along a row. */
function walked(s: Shape, metres: number, r: number) {
  if (!s.stretch) return metres / (RAD * r);
  const { along, by, bend, side } = shape(s);
  const arc = (Math.PI / 2) * r;
  const q = Math.floor(metres / (arc + by));
  const part = (m: number) => (m < arc ? (m / arc) * bend : bend + (m - arc) / side);
  return along + (q % 2 ? 90 * (q + 1) - part((q + 1) * (arc + by) - metres) : 90 * q + part(metres - q * (arc + by)));
}

/** The compass bearing straight out from a row. */
export function outward(s: Shape, bearing: number) {
  if (!s.stretch) return bearing;
  const { along, bend } = shape(s);
  const { f, across, up } = quarter(bearing, along);
  const turn = Math.min(1, f / bend) * 90;
  return along + across * (up > 0 ? turn : 180 - turn);
}

export const bearingOf = (x: number, z: number) => (Math.atan2(x, -z) / RAD + 360) % 360;
/** Works across north: a stand from 350 to 370 holds a bearing of 5. */
export const within = (bearing: number, from: number, to: number) => (((bearing - from) % 360) + 360) % 360 <= to - from;

/** The same sum as stadium_seats in api/catalogue.py. */
export const blocksIn = (s: Stadium, stand: Stand) =>
  Math.max(1, Math.floor((walk(s, stand.to, stand.banks[0].r) - walk(s, stand.from, stand.banks[0].r)) / s.blockWidth + 0.5));

export function buildStadium(s: Stadium): StadiumSeat[] {
  const out: StadiumSeat[] = [];
  for (const stand of s.stands) {
    const blocks = blocksIn(s, stand);
    const wide = (stand.to - stand.from) / blocks;
    // Seats are numbered from the left as you face the field, so bearings fall as numbers rise.
    for (let b = 0; b < blocks; b++) {
      const from = stand.from + wide * b;
      let row = 0;
      for (const bank of stand.banks) {
        let i = 0;
        for (const [own, rows] of bank.seats)
          for (let k = 0; k < rows; k++, i++, row++) {
            const colour = stand.panels?.[b % stand.panels.length] ?? own;
            const r = bank.r + i * bank.pitch;
            const [m0, m1] = [walk(s, from, r), walk(s, from + wide, r)];
            const count = Math.floor((m1 - m0 - s.aisle) / s.seatWidth + 1e-9);
            for (let n = 0; n < count; n++) {
              const at = walked(s, (m0 + m1) / 2 - (n - (count - 1) / 2) * s.seatWidth, r);
              const name = letters(row);
              out.push({
                id: `${stand.code}-${b + 1}-${name}${n + 1}`, row: name, number: n + 1, section: stand.name, price: stand.price, width: s.seatWidth,
                ...place(s, at, r), y: bank.y + i * bank.rise, stand: stand.code, block: b + 1, bearing: outward(s, at), colour,
              });
            }
          }
      }
    }
  }
  return out;
}

/** Where the roof is held up: at the front of every upper tier, on each aisle. They stand on the ground and pass through the tier below. */
const known = new WeakMap<Stadium, { x: number; z: number; to: number }[]>();
export function columns(s: Stadium) {
  const had = known.get(s);
  if (had) return had;
  const out = s.stands.flatMap((stand) => {
    const front = stand.banks[0];
    if (front.y < 8) return [];
    const blocks = blocksIn(s, stand);
    return Array.from({ length: blocks }, (_, b) => {
      const bearing = stand.from + ((stand.to - stand.from) * b) / blocks;
      const r = front.r + 0.4;
      const top = roofAt(s, bearing + 0.01, r);
      return top === null ? null : { ...place(s, bearing, r), to: top };
    }).filter((c) => c !== null);
  });
  known.set(s, out);
  return out;
}

/** Height of the roof over a point, or null under open sky. */
export function roofAt(s: Stadium, bearing: number, r: number): number | null {
  for (const roof of s.roofs) {
    if (!within(bearing, roof.from, roof.to)) continue;
    for (let i = 1; i < roof.line.length; i++) {
      const [[r0, y0], [r1, y1]] = [roof.line[i - 1], roof.line[i]];
      if (r >= r0 && r <= r1) return y0 + ((y1 - y0) * (r - r0)) / (r1 - r0);
    }
  }
  return null;
}

/** Bearing and height of the sun in degrees. Good to about half a degree, from the Astronomical Almanac's short formula. */
export function sunAt(when: Date, lat: number, lon: number) {
  const days = when.getTime() / 86400000 - 10957.5;
  const mean = 280.46 + 0.9856474 * days;
  const g = (357.528 + 0.9856003 * days) * RAD;
  const along = (mean + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const tilt = 23.439 * RAD;
  const right = Math.atan2(Math.cos(tilt) * Math.sin(along), Math.cos(along));
  const up = Math.asin(Math.sin(tilt) * Math.sin(along));
  const hour = (280.46062 + 360.98564737 * days + lon) * RAD - right;
  const height = Math.asin(Math.sin(lat * RAD) * Math.sin(up) + Math.cos(lat * RAD) * Math.cos(up) * Math.cos(hour));
  const from = Math.atan2(-Math.sin(hour), Math.tan(up) * Math.cos(lat * RAD) - Math.sin(lat * RAD) * Math.cos(hour));
  return { height: height / RAD, from: (from / RAD + 360) % 360 };
}

const deep = (b: Bank) => b.seats.reduce((n, [, k]) => n + k, 0) * b.pitch;

/** The outside of the ground: a wall behind whichever tier goes furthest back, and none where there are no stands. */
export function wallsOf(s: Stadium) {
  const cuts = [...new Set(s.stands.flatMap((t) => [t.from, t.to]).map((b) => ((b % 360) + 360) % 360))].sort((a, b) => a - b);
  const out: { from: number; to: number; /** Behind the lowest tier. */ inner: number; r: number; tall: number }[] = [];
  cuts.forEach((from, i) => {
    const to = cuts[i + 1] ?? cuts[0] + 360;
    const middle = (from + to) / 2;
    const here = s.stands.filter((t) => within(middle, t.from, t.to)).map((t) => {
      const last = t.banks[t.banks.length - 1];
      return { r: last.r + deep(last), y: last.y + (deep(last) / last.pitch) * last.rise };
    });
    if (!here.length) return;
    const back = here.reduce((a, b) => (b.r > a.r ? b : a));
    const r = back.r + 1.2;
    const roof = roofAt(s, middle, r);
    const tall = roof === null ? back.y + 1.2 : Math.min(roof - 0.2, back.y + 3.5);
    const [inner, last] = [Math.min(...here.map((h) => h.r)), out[out.length - 1]];
    if (last?.to === from && last.r === r && last.tall === tall && last.inner === inner) last.to = to;
    else out.push({ from, to, inner, r, tall });
  });
  return out;
}

/** Whether a straight line up from somebody's head gets out past the roofs and the tiers above. */
function clear(s: Stadium, seat: { x: number; y: number; z: number }, from: number, height: number, step = 0.5): boolean {
  const [tx, tz] = [Math.sin(from * RAD), -Math.cos(from * RAD)];
  const climb = Math.tan(height * RAD);
  const eye = seat.y + EYE_HEIGHT;
  const over = (bearing: number, r: number, low: number, high: number) => {
    const roof = roofAt(s, bearing, r);
    // Roofs slope down outwards while the ray climbs, so overlap the steps or it slips between them.
    if (roof !== null && roof >= low - 0.4 * step && roof <= high) return true;
    // Tiers are solid from their floor down half a metre; the front edge is the one that matters.
    return s.stands.some((t) => t.banks[0].y > seat.y + 2 && within(bearing, t.from, t.to) && t.banks.some((b) => {
      const floor = b.y + Math.max(0, r - b.r) * (b.rise / b.pitch);
      if (r < b.r - 0.5 || r > b.r + deep(b)) return false;
      // Under the back rows are the stairs and the outer wall, so nothing gets through there.
      return (floor >= low - 0.5 && floor <= high) || (r > b.r + 7 && low < floor);
    }));
  };
  // Walk until past the far wall, looking for anything in between.
  for (let d = step; ; d += step) {
    const { bearing, r } = flat(s, seat.x + tx * d, seat.z + tz * d);
    if (r > s.wall.radius) return true;
    if (over(bearing, r, eye + (d - step) * climb, eye + d * climb)) return false;
    if (eye + d * climb > (s.top ?? 30)) return true;
  }
}

/** Whether the sun reaches somebody's face. */
export function litAt(seat: StadiumSeat, s: Stadium, when: Date): boolean {
  const sun = sunAt(when, s.place.lat, s.place.lon);
  return sun.height > 0 && clear(s, seat, sun.from, sun.height);
}

/** The share of the sky a spot sees, from 0 to 1. Deep under a roof it's dark; out in the open it isn't. */
export function opening(s: Stadium, seat: { x: number; y: number; z: number }): number {
  let [seen, all] = [0, 0];
  for (const height of [12, 32, 52, 75])
    for (let from = 15; from < 360; from += 30) {
      const weight = Math.cos(height * RAD);
      all += weight;
      if (clear(s, seat, from, height, 1.5)) seen += weight;
    }
  return seen / all;
}

/** The lowest thing over a spot at floor height y: a roof or the tier above. Null under open sky. */
export function ceilingAt(s: Stadium, bearing: number, r: number, y: number): number | null {
  let low = roofAt(s, bearing, r) ?? Infinity;
  // Trusses hang about this far under a sheet roof.
  if (low < Infinity) low -= 1.2;
  for (const t of s.stands)
    if (t.banks[0].y > y + 2 && within(bearing, t.from, t.to))
      for (const b of t.banks)
        if (r >= b.r - 0.6 && r <= b.r + deep(b)) low = Math.min(low, b.y + Math.max(0, r - b.r) * (b.rise / b.pitch) - 0.7);
  return low === Infinity || low < y + 1 ? null : low;
}

/** Where to stand to look at a row from the front: as high as fits under whatever is above it. */
export function closeUp(s: Stadium, bearing: number, r: number, y: number) {
  const back = Math.max(r - 11, s.field.radius * 0.5);
  let high = y + 5.2;
  for (let t = 0; t < 0.99; t += 0.01) {
    const top = ceilingAt(s, bearing, back + (r - back) * t, y);
    // The line from the camera down to the row has to pass under it.
    if (top !== null) high = Math.min(high, (top - 0.5 - (y + 0.6) * t) / (1 - t));
  }
  return { r: back, y: Math.max(high, y + 0.85) };
}

/** A Twenty20 takes about three hours and twenty minutes; football takes two. */
const LASTS = { cricket: 200, football: 115 };
const clock = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });

export function shadeFor(seat: StadiumSeat, s: Stadium, start: Date): string {
  const at = (m: number) => new Date(start.getTime() + m * 60000);
  if (sunAt(start, s.place.lat, s.place.lon).height <= 0) return "Under the floodlights.";
  // The longest spell of sun. Low sun can flicker between the far tiers for a few minutes more.
  let [best, run] = [[0, 0], [0, 0]];
  for (let m = 0; m <= LASTS[s.sport]; m += 5) {
    run = litAt(seat, s, at(m)) ? [run[1] === m ? run[0] : m, m + 5] : run;
    if (run[1] - run[0] > best[1] - best[0]) best = run;
  }
  if (!best[1]) return "In the shade all match.";
  const until = clock.format(at(best[1]));
  return best[0] === 0 ? `In the sun until ${until}.` : `In the sun from ${clock.format(at(best[0]))} to ${until}.`;
}

export type StadiumView = { score: number; distance: number; /** Metres above the field. */ height: number; /** 0 is behind the bowler, 90 is square. */ side: number; column: boolean };

/** Our own rule of thumb: near, high enough to see gaps in the field, and behind the bowler's arm is best. */
export function viewOf(seat: StadiumSeat, s: Stadium): StadiumView {
  const distance = Math.hypot(seat.x, seat.z);
  const height = seat.y + EYE_HEIGHT;
  const off = Math.abs((((bearingOf(seat.x, seat.z) - s.field.turn) % 180) + 180) % 180);
  const side = Math.min(off, 180 - off);
  // The pitch is 20 metres long, so it needs a wider gap between columns when seen from the side.
  const column = columns(s).some((c) => {
    const along = (seat.x * (seat.x - c.x) + seat.z * (seat.z - c.z)) / distance;
    if (along < 0.5 || along > 25) return false;
    const across = Math.abs(seat.x * (seat.z - c.z) - seat.z * (seat.x - c.x)) / distance;
    const line = height * (1 - along / distance);
    return across < 0.3 + 10 * (along / distance) * Math.sin(side * RAD) && line < c.to;
  });
  const angle = s.sport === "cricket" ? side : 90 - side;
  const score = 100 - (distance - s.field.radius) * 0.35 - angle * 0.14 - Math.max(0, 6 - height) * 2.2 - (column ? 15 : 0);
  return { score: Math.round(Math.min(100, Math.max(0, score))), distance, height, side, column };
}
