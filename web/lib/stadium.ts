import { EYE_HEIGHT, type Seat } from "./venue";

export type Colour = "yellow" | "red" | "blue";
/** Rows that rise together, from the front. */
export type Bank = { r: number; y: number; pitch: number; rise: number; seats: [Colour, number][] };
/** Angles are compass bearings from the middle of the field: 0 is north, 90 is east. */
export type Stand = { code: string; name: string; from: number; to: number; price: number; banks: Bank[] };
export type Roof = { from: number; to: number; look: "pale" | "solar" | "concrete"; /** Distance out and height, from the field edge back. */ line: [number, number][] };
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
  field: { radius: number; rope: number; /** Which way the pitch points. */ turn: number };
  wall: { radius: number };
  stands: Stand[];
  roofs: Roof[];
  /** Floodlights: x, z, height. */
  masts: [number, number, number][];
};

/** x is east, z is south, y is up, and the middle of the field is at zero. */
export type StadiumSeat = Seat & { stand: string; block: number; bearing: number; colour: Colour };

export const RAD = Math.PI / 180;
const letters = (i: number) => (i < 26 ? "" : "A") + String.fromCharCode(65 + (i % 26));

export const place = (bearing: number, r: number) => ({ x: r * Math.sin(bearing * RAD), z: -r * Math.cos(bearing * RAD) });
export const bearingOf = (x: number, z: number) => (Math.atan2(x, -z) / RAD + 360) % 360;
/** Works across north: a stand from 350 to 370 holds a bearing of 5. */
export const within = (bearing: number, from: number, to: number) => (((bearing - from) % 360) + 360) % 360 <= to - from;

/** The same sum as stadium_seats in api/catalogue.py. */
export const blocksIn = (s: Stadium, stand: Stand) =>
  Math.max(1, Math.floor((((stand.to - stand.from) * Math.PI) / 180) * stand.banks[0].r / s.blockWidth + 0.5));

export function buildStadium(s: Stadium): StadiumSeat[] {
  const out: StadiumSeat[] = [];
  for (const stand of s.stands) {
    const blocks = blocksIn(s, stand);
    const wide = (stand.to - stand.from) / blocks;
    // Seats are numbered from the left as you face the field, so bearings fall as numbers rise.
    for (let b = 0; b < blocks; b++) {
      const middle = stand.from + wide * (b + 0.5);
      let row = 0;
      for (const bank of stand.banks) {
        let i = 0;
        for (const [colour, rows] of bank.seats)
          for (let k = 0; k < rows; k++, i++, row++) {
            const r = bank.r + i * bank.pitch;
            const count = Math.floor((((wide * Math.PI) / 180) * r - s.aisle) / s.seatWidth + 1e-9);
            for (let n = 0; n < count; n++) {
              const bearing = middle - (((n - (count - 1) / 2) * s.seatWidth) / r) / RAD;
              const name = letters(row);
              out.push({
                id: `${stand.code}-${b + 1}-${name}${n + 1}`, row: name, number: n + 1, section: stand.name, price: stand.price, width: s.seatWidth,
                ...place(bearing, r), y: bank.y + i * bank.rise, stand: stand.code, block: b + 1, bearing, colour,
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
      return top === null ? null : { ...place(bearing, r), to: top };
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

/** Whether the sun reaches somebody's face, past the roofs and the tiers above. */
export function litAt(seat: StadiumSeat, s: Stadium, when: Date): boolean {
  const sun = sunAt(when, s.place.lat, s.place.lon);
  if (sun.height <= 0) return false;
  const towards = place(sun.from, 1);
  const climb = Math.tan(sun.height * RAD);
  const eye = seat.y + EYE_HEIGHT;
  const over = (bearing: number, r: number, low: number, high: number) => {
    const roof = roofAt(s, bearing, r);
    // Roofs slope down outwards while the ray climbs, so overlap the steps or it slips between them.
    if (roof !== null && roof >= low - 0.2 && roof <= high) return true;
    // Tiers are solid from their floor down half a metre; the front edge is the one that matters.
    return s.stands.some((t) => t.banks[0].y > seat.y + 2 && within(bearing, t.from, t.to) && t.banks.some((b) => {
      const deep = b.seats.reduce((n, [, k]) => n + k, 0) * b.pitch;
      const floor = b.y + Math.max(0, r - b.r) * (b.rise / b.pitch);
      if (r < b.r - 0.5 || r > b.r + deep) return false;
      // Under the back rows are the stairs and the outer wall, so nothing gets through there.
      return (floor >= low - 0.5 && floor <= high) || (r > b.r + 7 && low < floor);
    }));
  };
  // Walk towards the sun until past the far wall, looking for anything in between.
  for (let d = 0.5; ; d += 0.5) {
    const [x, z] = [seat.x + towards.x * d, seat.z + towards.z * d];
    const r = Math.hypot(x, z);
    if (r > s.wall.radius) return true;
    if (over(bearingOf(x, z), r, eye + (d - 0.5) * climb, eye + d * climb)) return false;
    if (eye + d * climb > 30) return true;
  }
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
  const off = Math.abs((((seat.bearing - s.field.turn) % 180) + 180) % 180);
  const side = Math.min(off, 180 - off);
  // The pitch is 20 metres long, so it needs a wider gap between columns when seen from the side.
  const column = columns(s).some((c) => {
    const along = (seat.x * (seat.x - c.x) + seat.z * (seat.z - c.z)) / distance;
    if (along < 0.5 || along > 25) return false;
    const across = Math.abs(seat.x * (seat.z - c.z) - seat.z * (seat.x - c.x)) / distance;
    const line = height * (1 - along / distance);
    return across < 0.3 + 10 * (along / distance) * Math.sin(side * RAD) && line < c.to;
  });
  const score = 100 - (distance - s.field.radius) * 0.35 - side * 0.14 - Math.max(0, 6 - height) * 2.2 - (column ? 15 : 0);
  return { score: Math.round(Math.min(100, Math.max(0, score))), distance, height, side, column };
}
