import { EYE_HEIGHT, type Seat } from "./venue";

export type Colour = "yellow" | "red" | "blue" | "orange" | "green" | "mint" | "cream" | "grey" | "sky" | "navy";
/** Rows that rise together, from the front. */
export type Bank = { r: number; y: number; pitch: number; rise: number; seats: [Colour, number][] };
/** Angles are compass bearings from the middle of the field: 0 is north, 90 is east. */
export type Stand = { code: string; name: string; from: number; to: number; price: number; /** Colours that take turns from block to block, where the seats are laid in panels. */ panels?: Colour[]; banks: Bank[] };
export type Roof = { from: number; to: number; look: "pale" | "solar" | "concrete" | "fabric"; /** Colour of the sheets, if not the usual. */ tint?: string; /** Distance out and height, from the field edge back. */ line: [number, number][] };
/**
 * Straight stands scattered along a track. Each has a stretch of bearings to itself, `per` metres to a degree, so the rest of
 * the bowl's sums work unchanged: distance out is 100 at a stand's front row and grows towards its back.
 */
export type Circuit = {
  per: number;
  /** The middle of the track, in the direction the cars go, and how wide it is. */
  line: [number, number][];
  width: number;
  /** The garages: a box's middle, length, depth and the bearing it runs along. */
  pits: { at: [number, number]; long: number; deep: number; along: number };
  /** Front corners of each stand, right to left as you face the track. */
  runs: { from: number; to: number; a: [number, number]; b: [number, number] }[];
};
export type Stadium = {
  id: string;
  name: string;
  sport: "cricket" | "football" | "racing";
  /** How many seats the config makes. Tests on both sides check it. */
  seats: number;
  place: { lat: number; lon: number };
  seatWidth: number;
  aisle: number;
  blockWidth: number;
  /** Longer one way than the other: half the length of the straight sides, and the bearing they run along. Left out for a round ground. */
  stretch?: { along: number; by: number };
  /** A race track instead of a bowl. */
  circuit?: Circuit;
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
export type StadiumSeat = Seat & { stand: string; block: number; /** The way out from the field, square to the row. */ bearing: number; colour: Colour; /** In a tier with a railing: how far behind its front row you are, and how much higher. */ tier?: { back: number; up: number } };

export const RAD = Math.PI / 180;
const letters = (i: number) => (i < 26 ? "" : "A") + String.fromCharCode(65 + (i % 26));

type Shape = Pick<Stadium, "stretch" | "circuit"> & { field?: { radius: number } };

const FRONT = 100;
/** Tiers off the ground have a railing in front of the first row: how far in front, and the height of each bar above the floor. */
export const RAIL = { out: 0.55, bars: [[0.6, 0.625], [1, 1.04]] };
export const railed = (stand: Stand) => stand.banks[0].y > 3;

/** A stand's front corner, the way along it, and the way out behind it. */
function run(c: Circuit, bearing: number) {
  const it = c.runs.find((q) => within(bearing, q.from - 0.5, q.to + 0.5)) ?? c.runs[0];
  return { ...it, ...facing(it) };
}
function facing({ a, b }: Circuit["runs"][number]) {
  const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const [ax, az] = [(b[0] - a[0]) / long, (b[1] - a[1]) / long];
  return { long, ax, az };
}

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
  if (s.circuit) {
    const { a, from, ax, az } = run(s.circuit, bearing);
    const [m, out] = [((((bearing - from + 180) % 360) + 360) % 360 - 180) * s.circuit.per, r - FRONT];
    return { x: a[0] + ax * m + az * out, z: a[1] + az * m - ax * out };
  }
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
  if (s.circuit) {
    // The stand it is in, or else the nearest one it is in front of. Anywhere else is open ground, infinitely far out.
    let best = { bearing: 0, r: Infinity };
    let gap = Infinity;
    for (const it of s.circuit.runs) {
      const { long, ax, az } = facing(it);
      const [dx, dz] = [x - it.a[0], z - it.a[1]];
      const [m, out] = [dx * ax + dz * az, dx * az - dz * ax];
      const off = Math.max(0, -out);
      if (m < -1 || m > long + 1 || out > 60 || off >= gap) continue;
      gap = off;
      best = { bearing: it.from + m / s.circuit.per, r: FRONT + out };
    }
    return best;
  }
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
  if (s.circuit) return s.circuit.per * bearing;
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
  if (s.circuit) return metres / s.circuit.per;
  if (!s.stretch) return metres / (RAD * r);
  const { along, by, bend, side } = shape(s);
  const arc = (Math.PI / 2) * r;
  const q = Math.floor(metres / (arc + by));
  const part = (m: number) => (m < arc ? (m / arc) * bend : bend + (m - arc) / side);
  return along + (q % 2 ? 90 * (q + 1) - part((q + 1) * (arc + by) - metres) : 90 * q + part(metres - q * (arc + by)));
}

/** The compass bearing straight out from a row. */
export function outward(s: Shape, bearing: number) {
  if (s.circuit) {
    const { ax, az } = run(s.circuit, bearing);
    return bearingOf(az, -ax);
  }
  if (!s.stretch) return bearing;
  const { along, bend } = shape(s);
  const { f, across, up } = quarter(bearing, along);
  const turn = Math.min(1, f / bend) * 90;
  return along + across * (up > 0 ? turn : 180 - turn);
}

/** How far the ground goes from its middle, for cameras and shadows. */
export const reach = (s: Stadium) => (s.circuit ? 950 : s.wall.radius + (s.stretch?.by ?? 0));

/** Stand names for a sign or a plan. Along a track, one for each cluster: six numbered neighbours or two tiers share a name. */
export function signs(s: Stadium) {
  const short = (t: Stand) => t.name.replace(s.circuit ? / Stand.*| (Lower|Upper)$/ : " Stand", "");
  if (!s.circuit) return s.stands.map((t) => ({ word: short(t), stands: [t] }));
  return [...Map.groupBy(s.stands, short)].map(([word, stands]) => ({ word, stands }));
}

type Lap = { length: number; /** Metres from the start to each point of the line, and back to the start. */ at: number[] };
const laps = new WeakMap<Circuit, Lap>();
export function lap(s: Stadium): Lap {
  const c = s.circuit!;
  let had = laps.get(c);
  if (!had) {
    const at = [0];
    c.line.forEach(([x, z], i) => {
      const [nx, nz] = c.line[(i + 1) % c.line.length];
      at.push(at[i] + Math.hypot(nx - x, nz - z));
    });
    laps.set(c, (had = { length: at[at.length - 1], at }));
  }
  return had;
}

/** The nearest spot on the racing line. */
export function nearest(s: Stadium, x: number, z: number) {
  const { line } = s.circuit!;
  const best = { x: 0, z: 0, away: Infinity };
  let [ax, az] = line[line.length - 1];
  // Runs for every seat when looking for the best ones, so it makes nothing new on the way round.
  for (const point of line) {
    const bx = point[0];
    const bz = point[1];
    const dx = bx - ax;
    const dz = bz - az;
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    const px = ax + dx * t;
    const pz = az + dz * t;
    const away = (x - px) * (x - px) + (z - pz) * (z - pz);
    if (away < best.away) {
      best.x = px;
      best.z = pz;
      best.away = away;
    }
    ax = bx;
    az = bz;
  }
  best.away = Math.sqrt(best.away);
  return best;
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
                ...(railed(stand) && { tier: { back: r - stand.banks[0].r, up: bank.y + i * bank.rise - stand.banks[0].y } }),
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
    // At a track the next stand is too far off to matter.
    if (r > s.wall.radius || (s.circuit && r < 60)) return true;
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

type Spot = { x: number; y: number; z: number };

/**
 * Where to stand to see all of a stand, or all of one block, and how wide to look: `across` is degrees over the window.
 * Steps back over the grass until it fits, as high as it can without a roof or the tier above getting in the way.
 */
export function frame(s: Stadium, stand: Stand, wide: number, block?: number): { eye: Spot; aim: Spot; across: number } {
  const size = (stand.to - stand.from) / blocksIn(s, stand);
  const [from, to] = block ? [stand.from + size * (block - 1), stand.from + size * block] : [stand.from, stand.to];
  const ends = stand.banks.flatMap((b) => [b, { r: b.r + deep(b) - b.pitch, y: b.y + (deep(b) / b.pitch - 1) * b.rise }]);
  const sides = Array.from({ length: block ? 3 : 9 }, (_, i) => from + ((to - from) * i) / (block ? 2 : 8));
  const points = ends.flatMap(({ r, y }) => sides.map((b) => ({ ...place(s, b, r), y: y + 0.6, floor: y })));
  const middle = (from + to) / 2;
  const front = place(s, middle, ends[0].r);
  const out = outward(s, middle) * RAD;
  const [ox, oz] = [Math.sin(out), -Math.cos(out)];
  let best = { eye: { x: 0, y: 30, z: 0 }, aim: { ...front, y: ends[0].y }, across: 180 };
  for (let back = 12; back < 400; back *= 1.12) {
    const [x, z] = [front.x - ox * back, front.z - oz * back];
    const { r } = flat(s, x, z);
    if (r > s.field.radius - 1.5 && r < Infinity) {
      if (back > 60) break;
      continue;
    }
    let high = ends[0].y + 2 + back * 0.45;
    for (const p of points) {
      const far = Math.hypot(p.x - x, p.z - z);
      // Nothing hangs over the grass, so only the last stretch matters.
      for (let left = Math.min(far * 0.99, 45); left > 0.3; left -= 0.7) {
        const t = 1 - left / far;
        const { bearing, r } = flat(s, x + (p.x - x) * t, z + (p.z - z) * t);
        const top = ceilingAt(s, bearing, r, p.floor);
        if (top !== null) high = Math.min(high, (top - 0.3 - p.y * t) / (1 - t));
      }
    }
    const eye = { x, y: Math.max(high, ends[0].y + 1.4, 2), z };
    // Turn and tip to the middle of what has to fit.
    const seen = points.map((p) => {
      const [dx, dz] = [p.x - x, p.z - z];
      return { on: dx * ox + dz * oz, right: dx * -oz + dz * ox, up: p.y - eye.y };
    });
    const centre = (a: number[]) => (Math.min(...a) + Math.max(...a)) / 2;
    const yaw = centre(seen.map((p) => Math.atan2(p.right, p.on)));
    const turned = seen.map((p) => ({ on: p.on * Math.cos(yaw) + p.right * Math.sin(yaw), right: p.right * Math.cos(yaw) - p.on * Math.sin(yaw), up: p.up }));
    const tip = centre(turned.map((p) => Math.atan2(p.up, p.on)));
    const reach = Math.max(...turned.map((p) => {
      const ahead = p.on * Math.cos(tip) + p.up * Math.sin(tip);
      return ahead < 1 ? Infinity : Math.max(Math.abs(p.right), Math.abs(p.up * Math.cos(tip) - p.on * Math.sin(tip)) * wide * 1.12) / ahead;
    }));
    // Room round the edges, so it doesn't feel cropped.
    const across = (2 * Math.atan(reach * 1.18)) / RAD;
    if (across < best.across) {
      const [ax, az] = [ox * Math.cos(yaw) - oz * Math.sin(yaw), oz * Math.cos(yaw) + ox * Math.sin(yaw)];
      // The page's title lies over the top, so look a little high.
      const look = tip + 0.14 * Math.atan(Math.tan((across / 2) * RAD) / wide);
      best = { eye, aim: { x: x + ax * back, y: eye.y + Math.tan(look) * back, z: z + az * back }, across };
    }
    if (across < (wide > 1 ? 58 : 44)) break;
  }
  return best;
}

/** A Twenty20 takes about three hours and twenty minutes; football and a race take two. */
export const LASTS = { cricket: 200, football: 115, racing: 115 };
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
  if (!best[1]) return `In the shade all ${s.sport === "racing" ? "race" : "match"}.`;
  const until = clock.format(at(best[1]));
  return best[0] === 0 ? `In the sun until ${until}.` : `In the sun from ${clock.format(at(best[0]))} to ${until}.`;
}

export type StadiumView = { score: number; distance: number; /** Metres above the field. */ height: number; /** 0 is behind the bowler, 90 is square. */ side: number; column: boolean; /** What the railing in front of the tier crosses, and how much of the field it hides, from 0 to 1. */ rail: "pitch" | "field" | null; hidden: number; /** At a race track: metres of it you can see well. */ track: number };

/** Our own rule of thumb: near, high enough to see gaps in the field, and behind the bowler's arm is best. */
export function viewOf(seat: StadiumSeat, s: Stadium): StadiumView {
  // What people come to see: the pitch in the middle, or the nearest bit of track.
  const aim = s.circuit ? nearest(s, seat.x, seat.z) : { x: 0, z: 0 };
  const [px, pz] = [seat.x - aim.x, seat.z - aim.z];
  const distance = Math.hypot(px, pz);
  const height = seat.y + EYE_HEIGHT;
  const off = Math.abs((((bearingOf(seat.x, seat.z) - s.field.turn) % 180) + 180) % 180);
  const side = Math.min(off, 180 - off);
  // The pitch is 20 metres long, so it needs a wider gap between columns when seen from the side.
  const column = columns(s).some((c) => {
    const along = (px * (seat.x - c.x) + pz * (seat.z - c.z)) / distance;
    if (along < 0.5 || along > 25) return false;
    const across = Math.abs(px * (seat.z - c.z) - pz * (seat.x - c.x)) / distance;
    const line = height * (1 - along / distance);
    return across < 0.3 + 10 * (along / distance) * Math.sin(side * RAD) && line < c.to;
  });
  const { rail, hidden, cost } = behindRail(seat, s, px, pz, distance, height);
  if (s.circuit) {
    const track = inSight(s.circuit, seat);
    const score = 25 + 45 * Math.min(1, track / 1000) + 15 * Math.min(1, height / 12) + 15 * Math.max(0, 1 - Math.max(0, distance - 25) / 70) - (column ? 10 : 0) - cost;
    return { score: Math.round(score), distance, height, side, column, rail, hidden, track };
  }
  const angle = s.sport === "cricket" ? side : 90 - side;
  const score = 100 - (distance - s.field.radius) * 0.35 - angle * 0.14 - Math.max(0, 6 - height) * 2.2 - (column ? 15 : 0) - cost;
  return { score: Math.round(Math.min(100, Math.max(0, score))), distance, height, side, column, rail, hidden, track: 0 };
}

/** How much of the field, and of the part that matters most, is behind the bars of the railing when you look straight at it. */
function behindRail(seat: StadiumSeat, s: Stadium, px: number, pz: number, distance: number, height: number): { rail: StadiumView["rail"]; hidden: number; cost: number } {
  const facing = (px * Math.sin(seat.bearing * RAD) - pz * Math.cos(seat.bearing * RAD)) / distance;
  if (!seat.tier || facing < 0.2) return { rail: null, hidden: 0, cost: 0 };
  const away = (seat.tier.back + RAIL.out) / facing;
  const eye = seat.tier.up + EYE_HEIGHT;
  // Everything as degrees below level: the bars, then the ground from `near` to `far` metres away.
  const bars = RAIL.bars.map(([low, high]) => [Math.atan((eye - high) / away), Math.atan((eye - low) / away)]);
  const share = (half: number) => {
    const [top, bottom] = [Math.atan(height / (distance + half)), Math.atan(height / Math.max(1, distance - half))];
    return bars.reduce((sum, [a, b]) => sum + Math.max(0, Math.min(b, bottom) - Math.max(a, top)), 0) / (bottom - top);
  };
  const middle = share(s.circuit ? s.circuit.width / 2 : s.field.pitch ? s.field.pitch[1] / 2 : 10);
  const hidden = s.sport === "cricket" ? share(s.field.radius) : middle;
  return { rail: middle > 0.15 ? "pitch" : hidden > 0.05 ? "field" : null, hidden, cost: 15 * middle + 40 * (s.sport === "cricket" ? hidden : 0) };
}

/** The middle of every 20 metres or so of track, and how long that piece is. */
const trackBits = new WeakMap<Circuit, [x: number, z: number, long: number][]>();
function bitsOf(c: Circuit) {
  let had = trackBits.get(c);
  if (!had) {
    had = c.line.flatMap(([x, z], i) => {
      const [nx, nz] = c.line[(i + 1) % c.line.length];
      const long = Math.hypot(nx - x, nz - z);
      const steps = Math.ceil(long / 20);
      return Array.from({ length: steps }, (_, k): [number, number, number] => [x + ((nx - x) * (k + 0.5)) / steps, z + ((nz - z) * (k + 0.5)) / steps, long / steps]);
    });
    trackBits.set(c, had);
  }
  return had;
}

/** Metres of track within 450 metres and in front of a seat. Trees, garages and other stands aren't counted, so it is the most you'd see. */
function inSight(c: Circuit, seat: StadiumSeat) {
  const [ox, oz] = [Math.sin(seat.bearing * RAD), -Math.cos(seat.bearing * RAD)];
  let seen = 0;
  for (const [x, z, long] of bitsOf(c)) {
    const dx = x - seat.x;
    const dz = z - seat.z;
    const far2 = dx * dx + dz * dz;
    // Heads turn, but not to look behind the stand.
    if (far2 < 450 * 450 && -(dx * ox + dz * oz) > Math.sqrt(far2) * 0.17) seen += long;
  }
  return seen;
}
