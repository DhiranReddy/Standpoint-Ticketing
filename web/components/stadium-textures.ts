import * as THREE from "three";
import type { Stadium } from "@/lib/stadium";

/** Pictures drawn in the browser, so nothing is downloaded and nobody's photo is copied. */

export function canvas(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, tile = false) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (tile) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** The same numbers every time, so the ground looks the same on every visit. */
export const dice = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/** Soft cloudy noise from 0 to 1 that joins up at the edges. */
function noise(size: number, seed: number) {
  const roll = dice(seed);
  const grid = Float32Array.from({ length: size * size }, roll);
  const at = (x: number, y: number) => grid[(((y % size) + size) % size) * size + (((x % size) + size) % size)];
  const smooth = (t: number) => t * t * (3 - 2 * t);
  return (x: number, y: number) => {
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const [u, v] = [smooth(x - i), smooth(y - j)];
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
  };
}

/** Changes every pixel's brightness by a noise pattern. */
function speckle(g: CanvasRenderingContext2D, amount: (x: number, y: number) => number) {
  const { width: w, height: h } = g.canvas;
  const d = g.getImageData(0, 0, w, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const k = amount(x, y);
      const i = (y * w + x) * 4;
      d.data[i] *= k;
      d.data[i + 1] *= k;
      d.data[i + 2] *= k;
    }
  g.putImageData(d, 0, 0);
}

/** The whole sky as one wide picture. It is the backdrop and also lights the scene. */
export function sky(night: boolean, sunFrom: number, sunHeight: number) {
  const [w, h] = [1024, 512];
  const t = canvas(w, h, (g) => {
    const d = g.createImageData(w, h);
    const n = noise(64, 11);
    const puff = (x: number, y: number) => n(x, y) * 0.5 + n(x * 2.1, y * 2.1) * 0.25 + n(x * 4.3, y * 4.3) * 0.13 + n(x * 8.7, y * 8.7) * 0.08 + n(x * 17, y * 17) * 0.04;
    const mix = (a: number[], b: number[], k: number) => a.map((v, i) => v + (b[i] - v) * k);
    const [top, low, earth] = night ? [[7, 10, 20], [34, 36, 46], [16, 17, 18]] : [[86, 130, 180], [216, 221, 220], [124, 119, 100]];
    const sun = new THREE.Vector3().setFromSphericalCoords(1, (90 - sunHeight) * Math.PI / 180, 0);
    const p = new THREE.Vector3();
    for (let y = 0; y < h; y++) {
      const up = Math.PI / 2 - (y / h) * Math.PI;
      for (let x = 0; x < w; x++) {
        let c: number[];
        if (up < 0) c = mix(low, earth, Math.min(1, -up * 9));
        else {
          c = mix(low, top, Math.min(1, Math.pow(Math.sin(up), 0.62)));
          // Three's equirectangular u runs from -x round through +z; this makes `round` a compass bearing.
          const round = (x / w) * 360 + 90;
          p.setFromSphericalCoords(1, Math.PI / 2 - up, ((round - sunFrom) * Math.PI) / 180);
          const near = Math.max(0, p.dot(sun));
          // Clouds on a flat layer, so they bunch up towards the horizon.
          const k = 3.4 / (Math.sin(up) + 0.14);
          const a = (round * Math.PI) / 180;
          const cloud = Math.min(1, Math.max(0, puff(32 + Math.sin(a) * Math.cos(up) * k, 32 - Math.cos(a) * Math.cos(up) * k) - 0.52) * 4.4) * Math.min(1, up * 7);
          const thick = puff(40 + Math.sin(a) * Math.cos(up) * k * 1.1, 30 - Math.cos(a) * Math.cos(up) * k * 1.1);
          if (!night) {
            c = mix(c, [255, 244, 222], Math.pow(near, 60) * 0.7 + Math.pow(near, 6) * 0.16);
            c = mix(c, mix([250, 250, 248], [172, 182, 194], thick), cloud * 0.82);
            c = mix(c, [255, 252, 240], Math.pow(near, 1800));
          } else c = mix(c, [40, 42, 52], cloud * 0.5);
        }
        d.data.set([c[0], c[1], c[2], 255], (y * w + x) * 4);
      }
    }
    g.putImageData(d, 0, 0);
  });
  t.mapping = THREE.EquirectangularReflectionMapping;
  return t;
}

/** Rubbed, stained cement. */
export const cement = () => canvas(256, 256, (g) => {
  g.fillStyle = "#fff";
  g.fillRect(0, 0, 256, 256);
  const [a, b] = [noise(8, 3), noise(128, 5)];
  speckle(g, (x, y) => 0.8 + a(x / 32, y / 32) * 0.16 + b(x / 2, y / 2) * 0.09);
}, true);

/** Roofing sheets seen from above: ribs, joints and rain streaks. u goes round, v goes out. */
export const roofing = (look: "pale" | "solar" | "concrete" | "fabric", tint?: string) => canvas(512, 512, (g) => {
  g.fillStyle = tint ?? { pale: "#cfcabf", solar: "#cbc8bf", concrete: "#aaa69c", fabric: "#eceae4" }[look];
  g.fillRect(0, 0, 512, 512);
  const [a, b] = [noise(16, 21), noise(64, 9)];
  speckle(g, (x, y) => (look === "fabric" ? 0.95 + a(x / 64, y / 64) * 0.06 : 0.76 + a(x / 32, y / 128) * 0.17 + b(x / 8, y / 90) * 0.13));
  if (look === "concrete") {
    g.fillStyle = "rgb(40 38 34 / 0.35)";
    for (let i = 0; i < 512; i += 128) {
      g.fillRect(i, 0, 2, 512);
      g.fillRect(0, i, 512, 2);
    }
    return;
  }
  if (look === "fabric") {
    g.fillStyle = "rgb(90 90 90 / 0.3)";
    g.fillRect(0, 0, 3, 512);
    return;
  }
  g.fillStyle = "rgb(60 56 48 / 0.16)";
  for (let i = 0; i < 512; i += 16) g.fillRect(i, 0, 5, 512);
  g.fillStyle = "rgb(60 56 48 / 0.3)";
  for (const y of [120, 300]) g.fillRect(0, y, 512, 3);
  if (look !== "solar") return;
  // Panels in banks of three by four, with walkways of bare sheet between.
  for (let bank = 0; bank < 4; bank++)
    for (let row = 0; row < 3; row++)
      for (let k = 0; k < 6; k++) {
        const [x, y] = [28 + k * 77, 34 + bank * 118 + row * 33];
        g.fillStyle = (k * 7 + row * 3 + bank) % 5 ? "#46618f" : "#54709c";
        g.fillRect(x, y, 73, 30);
        g.fillStyle = "rgb(190 205 225 / 0.45)";
        for (let c = 1; c < 6; c++) g.fillRect(x + c * 12.2, y, 1, 30);
        g.fillRect(x, y + 15, 73, 1);
      }
}, true);

/** The outside of the bowl: piers, floors and dark openings behind them. One bay wide, whole height. */
export const outside = () => canvas(256, 512, (g) => {
  g.fillStyle = "#c9c3b4";
  g.fillRect(0, 0, 256, 512);
  for (let f = 0; f < 4; f++) {
    const y = 22 + f * 124;
    const deep = g.createLinearGradient(0, y, 0, y + 84);
    deep.addColorStop(0, "#22231f");
    deep.addColorStop(1, "#55534a");
    g.fillStyle = deep;
    g.fillRect(26, y, 204, 84);
    g.fillStyle = "#8f8a7d";
    g.fillRect(26, y + 62, 204, 22);
  }
  const n = noise(64, 31);
  speckle(g, (x, y) => 0.82 + n(x / 6, y / 60) * 0.24);
}, true);

/** Made-up sponsors, one after another along a strip. */
const BRANDS: [string, string, string][] = [
  ["MONSOON PAINTS", "#f4f1e8", "#b3232b"], ["Kaveri Cement", "#1f4f8b", "#ffffff"], ["TIFFIN EXPRESS", "#f2b31c", "#241a12"], ["Udaan Tyres", "#c2262e", "#ffffff"],
  ["NIMBU FIZZ", "#2f7d45", "#f8f3d4"], ["Chakra Fans", "#ffffff", "#233a7a"], ["PEACOCK SILKS", "#1c6a72", "#ffffff"], ["Lakshya Coaching", "#f7f4ec", "#d2581d"],
];
export const boards = (seed: number) => canvas(2048, 64, (g) => {
  const wide = 2048 / BRANDS.length;
  BRANDS.forEach((_, i) => {
    const [word, back, ink] = BRANDS[(i * 3 + seed) % BRANDS.length];
    g.fillStyle = back;
    g.fillRect(i * wide, 0, wide, 64);
    g.fillStyle = ink;
    g.font = `700 40px ${getComputedStyle(document.body).fontFamily}`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(word, (i + 0.5) * wide, 35, wide - 16);
  });
}, true);

/** Welded mesh between the field and the front row. */
export const mesh = () => canvas(128, 128, (g) => {
  g.clearRect(0, 0, 128, 128);
  g.strokeStyle = "rgb(70 100 80 / 0.9)";
  g.lineWidth = 3;
  for (let i = 0; i <= 128; i += 32) {
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i, 128);
    g.moveTo(0, i);
    g.lineTo(128, i);
    g.stroke();
  }
}, true);

/** Fine blades for close up. */
export const blades = () => canvas(256, 256, (g) => {
  g.fillStyle = "#808080";
  g.fillRect(0, 0, 256, 256);
  const n = noise(256, 77);
  speckle(g, (x, y) => 0.55 + n(x, y / 2) * 0.9);
}, true);

/** The turf from above. `half` is how many metres the picture reaches from the middle, both ways. */
export function turf(s: Stadium, half: number) {
  const size = 2048;
  const px = size / (2 * half);
  return canvas(size, size, (g) => {
    g.fillStyle = "#6f8a45";
    g.fillRect(0, 0, size, size);
    g.save();
    g.translate(size / 2, size / 2);
    g.rotate(s.field.turn * Math.PI / 180);
    g.scale(px, px);
    if (s.sport === "cricket") oval(g, s);
    else football(g, s, half);
    g.restore();
    const [a, b, c] = [noise(16, 41), noise(64, 43), noise(512, 47)];
    speckle(g, (x, y) => 0.8 + a(x / 128, y / 128) * 0.17 + b(x / 32, y / 32) * 0.12 + c(x / 2, y / 2) * 0.12);
  });
}

function oval(g: CanvasRenderingContext2D, s: Stadium) {
  const R = s.field.radius + (s.stretch?.by ?? 0) + 4;
  // Mown one way and back: the light catches the two differently.
  for (let i = -20; i < 20; i++) {
    g.fillStyle = i % 2 ? "#718c46" : "#7c974e";
    g.fillRect(-R, i * 5.5, 2 * R, 5.6);
  }
  // The square: drier and browner than the outfield, with old strips across it.
  g.fillStyle = "rgb(150 146 88 / 0.75)";
  g.fillRect(-18, -13.5, 36, 27);
  for (let i = -5; i <= 5; i++) {
    g.fillStyle = i === 0 ? "#cdb68c" : ["#a59e68", "#b0a16f", "#8e9656", "#ab9c69"][(i + 8) % 4];
    g.fillRect(i * 3.05 - 1.45, i ? -11 : -11.4, 2.9, i ? 22 : 22.8);
  }
  // Worn ends where the bowlers land.
  for (const end of [-1, 1]) {
    const worn = g.createRadialGradient(0, end * 8, 0.2, 0, end * 8, 2.4);
    worn.addColorStop(0, "rgb(150 118 78 / 0.8)");
    worn.addColorStop(1, "rgb(150 118 78 / 0)");
    g.fillStyle = worn;
    g.fillRect(-2.5, end * 8 - 2.5, 5, 5);
  }
  g.strokeStyle = "#fff";
  g.lineWidth = 0.1;
  for (const end of [-1, 1]) {
    const crease = end * 8.84;
    g.beginPath();
    g.moveTo(-1.83, crease);
    g.lineTo(1.83, crease);
    g.moveTo(-1.32, end * 10.06);
    g.lineTo(1.32, end * 10.06);
    for (const x of [-1.32, 1.32]) {
      g.moveTo(x, crease - end * 0.2);
      g.lineTo(x, end * 11.3);
    }
    g.stroke();
  }
  g.setLineDash([0.35, 2.4]);
  g.lineWidth = 0.32;
  g.beginPath();
  g.arc(0, -10.06, 27.43, Math.PI, 0);
  g.lineTo(27.43, 10.06);
  g.arc(0, 10.06, 27.43, 0, Math.PI);
  g.closePath();
  g.stroke();
}

function football(g: CanvasRenderingContext2D, s: Stadium, half: number) {
  const [long, wide] = s.field.pitch ?? [105, 68];
  const [L, W] = [long / 2, wide / 2];
  if (s.field.track) {
    // Eight running lanes round two bends and two straights.
    const [straight, bend] = s.field.track;
    g.fillStyle = "#a4553f";
    g.fillRect(-half, -half, 2 * half, 2 * half);
    g.fillStyle = "#6f8a45";
    const loop = (r: number) => {
      g.beginPath();
      g.arc(0, -straight / 2, r, Math.PI, 0);
      g.arc(0, straight / 2, r, 0, Math.PI);
      g.closePath();
    };
    g.strokeStyle = "rgb(255 255 255 / 0.75)";
    g.lineWidth = 0.1;
    for (let i = 0; i <= 8; i++) {
      loop(bend + i * 1.22);
      g.stroke();
    }
    loop(bend - 0.3);
    g.fill();
  }
  for (let i = 0; i < 18; i++) {
    g.fillStyle = i % 2 ? "#648840" : "#749a4c";
    g.fillRect(-W - 2.5, -L - 2.5 + (i * (long + 5)) / 18, wide + 5, (long + 5) / 18 + 0.05);
  }
  g.strokeStyle = "#fff";
  g.lineWidth = 0.14;
  g.strokeRect(-W, -L, wide, long);
  g.beginPath();
  g.moveTo(-W, 0);
  g.lineTo(W, 0);
  g.moveTo(9.15, 0);
  g.arc(0, 0, 9.15, 0, 2 * Math.PI);
  g.stroke();
  for (const end of [-1, 1]) {
    g.strokeRect(-20.16, end > 0 ? L - 16.5 : -L, 40.32, 16.5);
    g.strokeRect(-9.16, end > 0 ? L - 5.5 : -L, 18.32, 5.5);
    g.beginPath();
    const a = Math.acos(5.5 / 9.15);
    g.arc(0, end * (L - 11), 9.15, end > 0 ? -Math.PI / 2 - a : Math.PI / 2 - a, end > 0 ? -Math.PI / 2 + a : Math.PI / 2 + a);
    g.stroke();
  }
}
