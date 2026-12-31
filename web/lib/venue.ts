export type Section = {
  name: string;
  price: number;
  rows: string[];
  /** Seats in each block, left to right as the audience sees it. */
  blocks: number[];
  seatWidth: number;
  /** Distance between rows. */
  pitch: number;
  /** Height gained per row. */
  rise: number;
};

export type Hall = {
  id: string;
  name: string;
  screen: { width: number; height: number; bottom: number };
  firstRowZ: number;
  aisle: number;
  sections: Section[];
};

export type Seat = {
  id: string;
  row: string;
  number: number;
  section: string;
  price: number;
  width: number;
  /** Floor point under the seat. The screen is at z = 0; the audience looks towards -z. */
  x: number;
  y: number;
  z: number;
};

export type View = {
  /** How wide the screen looks, in degrees. */
  screenAngle: number;
  offCentre: number;
  /** Angle from eye level up to the top of the screen. */
  lookUp: number;
  distance: number;
  score: number;
};

export const EYE_HEIGHT = 1.15;
const DEG = 180 / Math.PI;

export function buildSeats(hall: Hall): Seat[] {
  const seats: Seat[] = [];
  let z = hall.firstRowZ;
  let y = 0;
  let first = true;
  for (const s of hall.sections) {
    const count = s.blocks.reduce((a, b) => a + b, 0);
    const width = count * s.seatWidth + (s.blocks.length - 1) * hall.aisle;
    for (const row of s.rows) {
      if (!first) {
        z += s.pitch;
        y += s.rise;
      }
      first = false;
      let x = -width / 2;
      let number = 1;
      for (const block of s.blocks) {
        for (let i = 0; i < block; i++) {
          seats.push({
            id: `${row}${number}`, row, number, section: s.name, price: s.price,
            width: s.seatWidth, x: x + s.seatWidth / 2, y, z,
          });
          x += s.seatWidth;
          number++;
        }
        x += hall.aisle;
      }
    }
  }
  return seats;
}

/**
 * The score is our own rule of thumb: a screen filling 36-55 degrees is ideal,
 * then points come off for sitting to the side or craning up.
 */
export function viewFrom(seat: Seat, hall: Hall): View {
  const { width, height, bottom } = hall.screen;
  const eye = seat.y + EYE_HEIGHT;
  const left = Math.atan2(-width / 2 - seat.x, seat.z);
  const right = Math.atan2(width / 2 - seat.x, seat.z);
  const screenAngle = (right - left) * DEG;
  const offCentre = Math.atan2(Math.abs(seat.x), seat.z) * DEG;
  const lookUp = Math.atan2(bottom + height - eye, seat.z) * DEG;
  const distance = Math.hypot(seat.x, bottom + height / 2 - eye, seat.z);
  const size = Math.max(0, 36 - screenAngle, screenAngle - 55);
  const score = 100 - size * 0.9 - offCentre * 0.7 - Math.max(0, lookUp - 20) * 1.1;
  return { screenAngle, offCentre, lookUp, distance, score: Math.round(Math.min(100, Math.max(0, score))) };
}

/** Sample availability until the booking API exists: repeatable, in small groups like real sales. */
export function sampleSold(seats: Seat[], show = 0): Set<string> {
  const sold = new Set<string>();
  let seed = 7 + show * 7919;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < seats.length; i++) {
    if (rand() > 0.13) continue;
    const group = 2 + Math.floor(rand() * 3);
    for (let j = i; j < i + group && seats[j]?.row === seats[i].row; j++) sold.add(seats[j].id);
    i += group;
  }
  return sold;
}
