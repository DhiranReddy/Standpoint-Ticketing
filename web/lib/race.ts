type Point = [number, number];

/** How sharply the road turns at each point: one over the radius of the bend, in metres. */
export function turning(line: Point[]) {
  const n = line.length;
  return line.map(([x, z], i) => {
    const [[ax, az], [bx, bz]] = [line[(i + n - 1) % n], line[(i + 1) % n]];
    const [u, v] = [Math.hypot(x - ax, z - az), Math.hypot(bx - x, bz - z)];
    const cross = ((x - ax) * (bz - z) - (z - az) * (bx - x)) / (u * v);
    return (2 * Math.abs(cross)) / Math.hypot(bx - ax, bz - az);
  });
}

const [TOP, GRIP, BRAKE, PUSH, STEP] = [88, 28, 38, 13, 5];

/** How fast a car goes at each spot, in metres a second: slow in the bends, braking before them and speeding up after. Rough figures, not a real car's. */
export function pace(line: Point[], lap: { length: number; at: number[] }) {
  const n = Math.floor(lap.length / STEP);
  const bend = turning(line);
  const spot = (d: number) => {
    const m = ((d % lap.length) + lap.length) % lap.length;
    let [lo, hi] = [0, line.length];
    while (hi - lo > 1) {
      const middle = (lo + hi) >> 1;
      if (lap.at[middle] <= m) lo = middle;
      else hi = middle;
    }
    const [[ax, az], [bx, bz]] = [line[lo], line[(lo + 1) % line.length]];
    const long = lap.at[lo + 1] - lap.at[lo];
    const [dx, dz, t] = [(bx - ax) / long, (bz - az) / long, (m - lap.at[lo]) / long];
    return { x: ax + (bx - ax) * t, z: az + (bz - az) * t, dx, dz, sharp: Math.max(bend[lo], bend[(lo + 1) % line.length]) * (long < 40 ? 1 : 0) };
  };
  const v = Float32Array.from({ length: n }, (_, i) => {
    const { sharp } = spot(i * STEP);
    return Math.min(TOP, Math.sqrt(GRIP / Math.max(sharp, 0.0001)));
  });
  // Twice round, because the lap joins up.
  for (let i = 2 * n - 1; i >= 0; i--) v[i % n] = Math.min(v[i % n], Math.sqrt(v[(i + 1) % n] ** 2 + 2 * BRAKE * STEP));
  for (let i = 0; i < 2 * n; i++) v[(i + 1) % n] = Math.min(v[(i + 1) % n], Math.sqrt(v[i % n] ** 2 + 2 * PUSH * STEP));
  return { at: spot, speed: (d: number) => v[Math.floor((((d % lap.length) + lap.length) % lap.length) / STEP) % n] };
}
