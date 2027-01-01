import * as THREE from "three";
import { asset } from "./asset";

type Meta = {
  range: Record<string, number>;
  hall: { vertices: number; indices: number; frontIndices: number };
  seats: { width: number; vertices: number; indices: number; count: number; sections: string[] }[];
  size: { half: number; depth: number; height: number };
};

/** Two baked lighting states: the house lights, and the light coming off the screen. */
type Light = { house: THREE.Texture; film: THREE.Texture; houseRange: number; filmRange: number };

export type Bake = {
  size: Meta["size"];
  detail: THREE.Texture;
  hall: Light & { room: THREE.BufferGeometry; front: THREE.BufferGeometry };
  seats: (Light & { geometry: THREE.BufferGeometry; sections: string[] })[];
};

const get = async (url: string) => {
  const r = await fetch(asset(url));
  if (!r.ok) throw new Error(`${url} answered ${r.status}`);
  return r;
};

async function texture(url: string, perVertex = false) {
  const t = await new THREE.TextureLoader().loadAsync(asset(url));
  t.flipY = false;
  t.generateMipmaps = false;
  t.minFilter = t.magFilter = perVertex ? THREE.NearestFilter : THREE.LinearFilter;
  return t;
}

async function load(id: string): Promise<Bake> {
  const meta: Meta = await (await get(`${id}/bake.json`)).json();
  const light = async (name: string, perVertex: boolean): Promise<Light> => {
    const [house, film] = await Promise.all(["house", "film"].map((s) => texture(`${id}/${name}-${s}.webp`, perVertex)));
    return { house, film, houseRange: meta.range[`${name}-house`], filmRange: meta.range[`${name}-film`] };
  };
  const bin = async (name: string) => (await get(`${id}/${name}.bin`)).arrayBuffer();

  const [detail, hallLight, hallBin, ...seats] = await Promise.all([
    new THREE.TextureLoader().loadAsync(asset("detail.webp")),
    light("hall", false),
    bin("hall"),
    ...meta.seats.map(async (s, i) => {
      const [l, b] = await Promise.all([light(`seat${i}`, true), bin(`seat${i}`)]);
      const n = s.vertices;
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(b, 0, n * 3), 3));
      geometry.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(b, n * 12, n * 3), 3));
      geometry.setAttribute("part", new THREE.BufferAttribute(new Uint8Array(b, n * 24, n * 4), 4));
      geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(b, n * 28, s.indices), 1));
      return { ...l, geometry, sections: s.sections };
    }),
  ]);
  detail.wrapS = detail.wrapT = THREE.RepeatWrapping;
  detail.anisotropy = 4;

  const n = meta.hall.vertices;
  const index = new Uint32Array(hallBin, n * 28, meta.hall.indices);
  const cut = meta.hall.indices - meta.hall.frontIndices;
  const attributes = {
    position: new THREE.BufferAttribute(new Float32Array(hallBin, 0, n * 3), 3),
    tile: new THREE.BufferAttribute(new Float32Array(hallBin, n * 12, n * 2), 2),
    lightUv: new THREE.BufferAttribute(new Uint16Array(hallBin, n * 20, n * 2), 2, true),
    material: new THREE.BufferAttribute(new Uint8Array(hallBin, n * 24, n * 4), 4),
  };
  const part = (i: Uint32Array) => {
    const g = new THREE.BufferGeometry();
    for (const [k, v] of Object.entries(attributes)) g.setAttribute(k, v);
    g.setIndex(new THREE.BufferAttribute(i, 1));
    return g;
  };
  return {
    size: meta.size,
    detail,
    hall: { ...hallLight, room: part(index.subarray(0, cut)), front: part(index.subarray(cut)) },
    seats,
  };
}

const cache = new Map<string, Promise<Bake>>();
export function loadBake(id: string) {
  if (!cache.has(id)) cache.set(id, load(id));
  return cache.get(id)!;
}
