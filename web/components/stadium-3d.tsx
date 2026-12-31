"use client";
/* eslint-disable react-hooks/immutability -- three.js objects are changed in place */

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { bearingOf, blocksIn, columns, place as spot, RAD, roofAt, sunAt, within, type Bank, type Roof, type Stadium, type StadiumSeat, type Stand } from "@/lib/stadium";
import { EYE_HEIGHT } from "@/lib/venue";
import Rig, { type Place } from "./rig";

type Props = {
  stadium: Stadium;
  start: Date;
  seats: StadiumSeat[];
  sold: Set<string>;
  picked: string[];
  seated: StadiumSeat | null;
  /** A block to look at closely before choosing a seat. */
  near: StadiumSeat | null;
  covered: number;
  onSeat: (s: StadiumSeat) => void;
  onNear: (s: StadiumSeat) => void;
};

const COLOURS = { yellow: "#dcab3c", red: "#9c3337", blue: "#3b629b", taken: "#34363a", mine: "#fff6df" };
/** Blocks closer than this get seats with legs and thickness. */
const DETAIL = 26;
type Point = [number, number];

/** Sweeps an outline of (distance out, height) round part of the bowl. */
function sweep(outline: Point[], from: number, to: number, step = 2) {
  const g = new THREE.LatheGeometry(outline.map(([r, y]) => new THREE.Vector2(r, y)), Math.max(1, Math.ceil((to - from) / step)), Math.PI - to * RAD, (to - from) * RAD);
  return g;
}

/** Closes the end of a sweep, so tiers look solid from the side. */
function cap(outline: Point[], bearing: number) {
  const g = new THREE.ShapeGeometry(new THREE.Shape(outline.map(([r, y]) => new THREE.Vector2(r, y))));
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const { x, z } = spot(bearing, p.getX(i));
    p.setXYZ(i, x, p.getY(i), z);
  }
  g.computeVertexNormals();
  return g;
}

const depth = (b: Bank) => b.seats.reduce((n, [, k]) => n + k, 0);

/** The concrete under a stand's rows, as a closed outline from the front foot round and back. */
function terrace(banks: Bank[]): Point[] {
  const steps: Point[] = [];
  for (const b of banks)
    for (let i = 0; i < depth(b); i++) {
      const [r, y] = [b.r + i * b.pitch, b.y + i * b.rise];
      steps.push([r - 0.5, y], [r - 0.5 + b.pitch, y]);
    }
  const [front, back] = [steps[0], steps[steps.length - 1]];
  if (front[1] < 3) return [[front[0], 0], ...steps, [back[0], 0], [front[0], 0]];
  return [[front[0], front[1] - 0.6], ...steps, [back[0], back[1] - 0.6], [front[0] + 2, front[1] - 0.6], [front[0], front[1] - 0.6]];
}

function canvas(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** The outfield from above, with mowing stripes across the pitch, the used strips, the circle and the rope. */
function grass(s: Stadium) {
  const px = 2048 / (2 * s.field.radius);
  return canvas(2048, 2048, (g) => {
    g.translate(1024, 1024);
    g.rotate(s.field.turn * RAD);
    g.scale(px, px);
    const R = s.field.radius;
    for (let i = -14; i < 14; i++) {
      g.fillStyle = i % 2 ? "#5a7d3c" : "#668946";
      g.fillRect(-R, i * 5, 2 * R, 5.05);
    }
    // Old strips either side of the one in use.
    for (let i = -6; i <= 6; i++) {
      g.fillStyle = i === 0 ? "#d0b483" : ["#7f8a4a", "#93894f", "#6f8443", "#8a8b50"][(i + 8) % 4];
      g.fillRect(i * 3.05 - 1.5, i ? -10.5 : -11.3, 3, i ? 21 : 22.6);
    }
    g.strokeStyle = "#fff";
    g.lineWidth = 0.09;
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
    g.setLineDash([0.4, 2.3]);
    g.lineWidth = 0.4;
    g.beginPath();
    g.arc(0, -10.06, 27.43, Math.PI, 0);
    g.lineTo(27.43, 10.06);
    g.arc(0, 10.06, 27.43, 0, Math.PI);
    g.closePath();
    g.stroke();
    g.setLineDash([]);
    g.lineWidth = 0.5;
    g.beginPath();
    g.arc(0, 0, s.field.rope, 0, 2 * Math.PI);
    g.stroke();
  });
}

const sheets = {
  pale: () => canvas(64, 64, (g) => {
    g.fillStyle = "#d8d1c4";
    g.fillRect(0, 0, 64, 64);
    g.fillStyle = "#c4bcae";
    for (let i = 0; i < 64; i += 16) g.fillRect(i, 0, 4, 64);
  }),
  solar: () => canvas(128, 256, (g) => {
    g.fillStyle = "#a9a79f";
    g.fillRect(0, 0, 128, 256);
    g.fillStyle = "#39465a";
    for (let y = 6; y < 250; y += 25) g.fillRect(10, y, 108, 20);
  }),
  concrete: () => canvas(8, 8, (g) => {
    g.fillStyle = "#bdb9b0";
    g.fillRect(0, 0, 8, 8);
  }),
};

/** Straight pieces between two points, all in one draw call. */
function Beams({ from, to, thick, colour, round }: { from: THREE.Vector3[]; to: THREE.Vector3[]; thick: number; colour: string; round?: boolean }) {
  const mesh = useRef<THREE.InstancedMesh>(null!);
  useLayoutEffect(() => {
    const o = new THREE.Object3D();
    from.forEach((a, i) => {
      const b = to[i];
      o.position.lerpVectors(a, b, 0.5);
      o.lookAt(b);
      o.scale.set(thick, thick, a.distanceTo(b));
      o.updateMatrix();
      mesh.current.setMatrixAt(i, o.matrix);
    });
    mesh.current.instanceMatrix.needsUpdate = true;
    mesh.current.computeBoundingSphere();
  }, [from, to, thick]);
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, from.length]} castShadow={round}>
      {round ? <cylinderGeometry args={[0.5, 0.5, 1, 14]} onUpdate={(g) => g.userData.lies || (g.rotateX(Math.PI / 2), (g.userData.lies = true))} /> : <boxGeometry />}
      <meshLambertMaterial color={colour} />
    </instancedMesh>
  );
}

const v = (bearing: number, r: number, y: number) => {
  const { x, z } = spot(bearing, r);
  return new THREE.Vector3(x, y, z);
};

function RoofOver({ roof }: { roof: Roof }) {
  const { top, under, map, ribs } = useMemo(() => {
    const { from, to, line } = roof;
    const [inner, outer] = [line[0], line[line.length - 1]];
    const map = sheets[roof.look]();
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(Math.round(((to - from) * RAD * 90) / (roof.look === "solar" ? 3.4 : 2)), 1);
    const ribs: [THREE.Vector3[], THREE.Vector3[]] = [[], []];
    const bay = (to - from) / Math.round((to - from) / 5);
    for (let b = from; b <= to + 0.01; b += bay)
      for (let i = 1; i < line.length; i++) {
        const [a, z] = [line[i - 1], line[i]];
        ribs[0].push(v(b, a[0] + 0.3, a[1] - 0.45), v(b, a[0] + 0.3, a[1] - 0.45));
        ribs[1].push(v(b, z[0], z[1] - 0.45), v(b, (a[0] + z[0]) / 2, (a[1] + z[1]) / 2 - 1.7));
        ribs[0].push(v(b, (a[0] + z[0]) / 2, (a[1] + z[1]) / 2 - 1.7));
        ribs[1].push(v(b, z[0], z[1] - 0.45));
      }
    // Rings that tie the ribs together.
    for (const t of [0.02, 0.27, 0.5, 0.75])
      for (let b = from; b < to - 0.01; b += bay) {
        const r = inner[0] + (outer[0] - inner[0]) * t;
        const y = (roofLine(line, r) ?? inner[1]) - 0.55;
        ribs[0].push(v(b, r, y));
        ribs[1].push(v(b + bay, r, y));
      }
    const drop = line.map(([r, y]): Point => [r, y - 0.25]);
    return { top: sweep(line, from, to), under: sweep([[inner[0], inner[1] + 0.05], [inner[0], inner[1] - 0.8], ...drop.slice(0), [outer[0], outer[1]]], from, to), map, ribs };
  }, [roof]);
  return (
    <>
      <mesh geometry={top} castShadow>
        <meshLambertMaterial map={map} side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={under}>
        <meshLambertMaterial color={roof.look === "concrete" ? "#a7a396" : "#7d8078"} side={THREE.DoubleSide} flatShading />
      </mesh>
      {roof.look !== "concrete" && <Beams from={ribs[0]} to={ribs[1]} thick={0.16} colour="#2f4238" />}
    </>
  );
}

const roofLine = (line: [number, number][], r: number) => {
  for (let i = 1; i < line.length; i++) if (r <= line[i][0]) return line[i - 1][1] + ((line[i][1] - line[i - 1][1]) * (r - line[i - 1][0])) / (line[i][0] - line[i - 1][0]);
  return null;
};

type Block = { stand: Stand; number: number; from: number; to: number; seats: StadiumSeat[]; shaded: boolean };

/** Everything that never changes: concrete, field, fence, roofs, lights and trees. */
function Ground({ stadium: s, night }: { stadium: Stadium; night: boolean }) {
  const made = useMemo(() => {
    const tiers = s.stands.flatMap((stand) => {
      const line = terrace(stand.banks);
      return [sweep(line, stand.from, stand.to), cap(line, stand.from), cap(line, stand.to)];
    });
    // Lathe and shape geometry differ in what they index, so flatten before joining.
    const join = (g: THREE.BufferGeometry[]) => {
      const all = mergeGeometries(g.map((x) => x.toNonIndexed()));
      all.computeVertexNormals();
      return all;
    };
    const uppers = s.stands.filter((t) => t.banks[0].y > 3);
    const fascia = uppers.map((t) => sweep([[t.banks[0].r - 0.55, t.banks[0].y - 0.75], [t.banks[0].r - 0.55, t.banks[0].y + 0.45]], t.from, t.to));
    const rails = uppers.flatMap((t) => [0.8, 1.05].map((h) => sweep([[t.banks[0].r - 0.55, t.banks[0].y + h - 0.03], [t.banks[0].r - 0.55, t.banks[0].y + h + 0.03]], t.from, t.to)));
    // Glass in front of the boxes, and behind the lounges.
    const glass = s.stands.filter((t) => depth(t.banks[0]) < 5).map((t) => {
      const back = t.banks[0].r + depth(t.banks[0]) * t.banks[0].pitch - 0.4;
      return sweep([[back, t.banks[0].y + 0.9], [back, t.banks[0].y + 3]], t.from, t.to);
    });
    const outer = s.wall.radius - 0.6;
    const wall = sweep([[outer, 0], [outer, 15.6]], 0, 360, 3);
    const posts: [THREE.Vector3[], THREE.Vector3[]] = [[], []];
    const fence = s.field.radius + 1.4;
    for (let b = 0; b < 360; b += 2.4) {
      posts[0].push(v(b, fence, 0));
      posts[1].push(v(b, fence, 2.4));
      for (const h of [1.2, 1.8, 2.4]) {
        posts[0].push(v(b, fence, h));
        posts[1].push(v(b + 2.4, fence, h));
      }
    }
    const cols = columns(s);
    const masts: [THREE.Vector3[], THREE.Vector3[]] = [[], []];
    for (const [x, z, h] of s.masts) {
      const foot = (i: number, y: number) => {
        const w = 2.6 - 1.7 * (y / h);
        return new THREE.Vector3(x + (i === 0 || i === 3 ? -w : w), y, z + (i < 2 ? -w : w));
      };
      for (let y = 0; y < h - 3; y += 5)
        for (let i = 0; i < 4; i++) {
          masts[0].push(foot(i, y), foot(i, y), foot(i, y));
          masts[1].push(foot(i, y + 5), foot((i + 1) % 4, y + 5), foot((i + 1) % 4, y));
        }
    }
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const trees = Array.from({ length: 900 }, () => {
      const [b, r] = [random() * 360, 124 + 190 * Math.sqrt(random())];
      return { at: v(b, r, 4 + random() * 4), size: 3.5 + random() * 4.5, tone: random() };
    });
    return { tiers: join(tiers), fascia: join(fascia), rails: join(rails), glass: glass.length ? join(glass) : null, wall, posts, trees, masts,
      poles: [cols.map((c) => new THREE.Vector3(c.x, 0, c.z)), cols.map((c) => new THREE.Vector3(c.x, c.to, c.z))] };
  }, [s]);
  const field = useMemo(() => grass(s), [s]);
  const leaves = useRef<THREE.InstancedMesh>(null!);
  useLayoutEffect(() => {
    const o = new THREE.Object3D();
    const c = new THREE.Color();
    made.trees.forEach((t, i) => {
      o.position.copy(t.at);
      o.scale.set(t.size, t.size * 0.85, t.size);
      o.rotation.y = i;
      o.updateMatrix();
      leaves.current.setMatrixAt(i, o.matrix);
      leaves.current.setColorAt(i, c.setHSL(0.27 + t.tone * 0.05, 0.28, 0.2 + t.tone * 0.08));
    });
    leaves.current.computeBoundingSphere();
  }, [made]);
  return (
    <>
      <mesh rotation-x={-Math.PI / 2} position-y={-0.15}>
        <circleGeometry args={[600, 48]} />
        <meshLambertMaterial color="#4c5142" />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position-y={-0.05} receiveShadow>
        <circleGeometry args={[s.wall.radius + 8, 72]} />
        <meshLambertMaterial color="#8b857b" />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} receiveShadow>
        <circleGeometry args={[s.field.radius, 96]} />
        <meshLambertMaterial map={field} />
      </mesh>
      <mesh geometry={made.tiers} castShadow receiveShadow>
        <meshLambertMaterial color="#aaa69c" side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={made.wall} castShadow receiveShadow>
        <meshLambertMaterial color="#c3b79f" side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={made.fascia} receiveShadow>
        <meshLambertMaterial color="#45464b" side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={made.rails}>
        <meshLambertMaterial color="#5b6b60" side={THREE.DoubleSide} />
      </mesh>
      {made.glass && (
        <mesh geometry={made.glass}>
          <meshLambertMaterial color="#27343b" side={THREE.DoubleSide} />
        </mesh>
      )}
      <Beams from={made.posts[0]} to={made.posts[1]} thick={0.05} colour="#3f6b4c" />
      <Beams from={made.poles[0]} to={made.poles[1]} thick={0.6} colour="#aca598" round />
      <Beams from={made.masts[0]} to={made.masts[1]} thick={0.22} colour="#8d6f6a" />
      {s.masts.map(([x, z, h]) => (
        <group key={`${x} ${z}`} position={[x, h, z]} rotation-y={Math.atan2(-x, -z)}>
          <mesh rotation-x={0.35}>
            <boxGeometry args={[9, 6.5, 0.5]} />
            <meshLambertMaterial color="#6c6f70" />
          </mesh>
          {[...Array(24)].map((_, i) => (
            <mesh key={i} position={[(i % 6) * 1.4 - 3.5, Math.floor(i / 6) * 1.5 - 2.2, 0.35 - (Math.floor(i / 6) * 1.5 - 2.2) * -0.36]} rotation-x={0.35}>
              <circleGeometry args={[0.52, 12]} />
              <meshBasicMaterial color={night ? "#ffffff" : "#c9cdc9"} />
            </mesh>
          ))}
        </group>
      ))}
      {s.roofs.map((r) => <RoofOver key={r.from} roof={r} />)}
      <instancedMesh ref={leaves} args={[undefined, undefined, made.trees.length]}>
        <icosahedronGeometry args={[1, 2]} />
        <meshLambertMaterial flatShading />
      </instancedMesh>
    </>
  );
}

const plane = (w: number, h: number, x: number, y: number, z: number, tip: number) => new THREE.PlaneGeometry(w, h).rotateX(tip).translate(x, y, z);
const box = (w: number, h: number, d: number, x: number, y: number, z: number, tip = 0) => new THREE.BoxGeometry(w, h, d).rotateX(tip).translate(x, y, z);

/** One block's seats. Plain from far away, with thickness and legs close up. */
function BlockSeats({ block, sold, picked, seated, shapes }: { block: Block; sold: Set<string>; picked: string[]; seated: StadiumSeat | null; shapes: Record<"far" | "close", THREE.BufferGeometry> }) {
  const mesh = useRef<THREE.InstancedMesh>(null!);
  const centre = useMemo(() => {
    const m = block.seats[Math.floor(block.seats.length / 2)];
    return new THREE.Vector3(m.x, m.y, m.z);
  }, [block]);
  useLayoutEffect(() => {
    const o = new THREE.Object3D();
    const c = new THREE.Color();
    block.seats.forEach((s, i) => {
      o.position.set(s.x, s.y, s.z);
      // Seats face -z when unturned, which is north, so a seat in the south needs no turn.
      o.rotation.y = Math.PI - s.bearing * RAD;
      // You can't see the seat you're in.
      o.scale.setScalar(seated === s ? 0.001 : 1);
      o.updateMatrix();
      mesh.current.setMatrixAt(i, o.matrix);
      const mine = picked.includes(s.id);
      c.set(mine ? COLOURS.mine : sold.has(s.id) ? COLOURS.taken : COLOURS[s.colour]);
      if (block.shaded && !mine) c.multiplyScalar(0.82);
      mesh.current.setColorAt(i, c);
    });
    mesh.current.instanceMatrix.needsUpdate = true;
    mesh.current.instanceColor!.needsUpdate = true;
    mesh.current.computeBoundingSphere();
  }, [block, sold, picked, seated]);
  useFrame(({ camera }) => {
    mesh.current.geometry = camera.position.distanceTo(centre) < DETAIL ? shapes.close : shapes.far;
  });
  return (
    <instancedMesh ref={mesh} args={[shapes.far, undefined, block.seats.length]} userData={{ block }} receiveShadow>
      <meshLambertMaterial side={THREE.DoubleSide} />
    </instancedMesh>
  );
}

/** Stand names floating where the stands are. */
function Names({ stadium: s }: { stadium: Stadium }) {
  // Bigger where the ground is drawn small, as on a phone.
  const big = useThree((t) => THREE.MathUtils.clamp(700 / t.size.width, 1, 1.8));
  const names = useMemo(() => s.stands.map((t) => ({ t, top: !s.stands.some((o) => o.banks[0].y > t.banks[0].y + 1 && within((t.from + t.to) / 2, o.from, o.to)) })).filter(({ t, top }) => top || (depth(t.banks[0]) >= 5 && t.to - t.from > 14)).map(({ t, top }) => {
    const map = canvas(512, 96, (g) => {
      g.font = `600 58px ${getComputedStyle(document.body).fontFamily}`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.lineWidth = 12;
      g.lineJoin = "round";
      g.strokeStyle = "rgb(0 0 0 / 0.75)";
      const full = t.name.replace(" Stand", "");
      // Short enough to show whole in the gap under a roof.
      const word = top || full.length < 5 ? full : t.code;
      g.strokeText(word, 256, 52);
      g.fillStyle = "#fff6df";
      g.fillText(word, 256, 52);
    });
    const [b, last] = [t.banks[0], t.banks[t.banks.length - 1]];
    const middle = (t.from + t.to) / 2;
    // The top tier's name sits on its roof. Lower ones sit over their seats, and hide when a roof is in the way.
    const r = (b.r + last.r + depth(last) * last.pitch) / 2;
    return { key: t.code, map, top, at: v(middle, top ? r : b.r + 3, top ? (roofAt(s, middle, r) ?? b.y) + 3 : b.y + 4) };
  }), [s]);
  return names.map((n) => (
    <sprite key={n.key} position={n.at} scale={[34 * big, 6.4 * big, 1]} renderOrder={5}>
      <spriteMaterial map={n.map} depthTest={!n.top} transparent toneMapped={false} />
    </sprite>
  ));
}

function Light({ stadium: s, start }: { stadium: Stadium; start: Date }) {
  const sun = sunAt(start, s.place.lat, s.place.lon);
  const gl = useThree((t) => t.gl);
  const light = useRef<THREE.DirectionalLight>(null!);
  useLayoutEffect(() => {
    if (!light.current) return;
    // Nothing moves, so the shadows are drawn once.
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
  }, [gl, s, start]);
  if (sun.height < 0)
    return (
      <>
        <hemisphereLight args={["#a9b5cc", "#5d6654", 0.95]} />
        {s.masts.map(([x, z, h]) => <directionalLight key={`${x} ${z}`} position={[x, h, z]} intensity={0.85} color="#f4f7ff" />)}
      </>
    );
  const d = spot(sun.from, Math.cos(sun.height * RAD) * 220);
  const warm = Math.max(0, Math.min(1, 1 - sun.height / 35));
  return (
    <>
      <hemisphereLight args={["#dbe6f0", "#a39d84", 1.75]} />
      <directionalLight ref={light} castShadow position={[d.x, Math.sin(sun.height * RAD) * 220, d.z]} intensity={2.3} color={new THREE.Color("#fff8ec").lerp(new THREE.Color("#ffd29a"), warm)}
        shadow-mapSize={[4096, 4096]} shadow-camera-left={-125} shadow-camera-right={125} shadow-camera-top={125} shadow-camera-bottom={-125} shadow-camera-far={460} shadow-bias={-0.0006} shadow-normalBias={0.25} />
    </>
  );
}

/** Paler near the horizon, as skies are. */
function Sky({ night }: { night: boolean }) {
  const map = useMemo(() => canvas(4, 256, (g) => {
    const fade = g.createLinearGradient(0, 0, 0, 256);
    for (const [at, c] of night ? [[0, "#05070d"], [0.5, "#141a28"]] as const : [[0, "#4f86bd"], [0.35, "#8fb4d4"], [0.5, "#d3dde2"]] as const) fade.addColorStop(at, c);
    g.fillStyle = fade;
    g.fillRect(0, 0, 4, 256);
  }), [night]);
  return (
    <mesh scale={700} renderOrder={-1}>
      <sphereGeometry args={[1, 32, 24]} />
      <meshBasicMaterial map={map} side={THREE.BackSide} fog={false} depthWrite={false} toneMapped={false} />
    </mesh>
  );
}

/** Taps: a stand from far away, then a seat. */
function Taps({ stadium: s, seated, near, onSeat, onNear }: Pick<Props, "stadium" | "seated" | "near" | "onSeat" | "onNear">) {
  const { camera, scene, gl } = useThree();
  useEffect(() => {
    const element = gl.domElement;
    let down: PointerEvent | null = null;
    const press = (e: PointerEvent) => void (down = e.isPrimary ? e : null);
    const lift = (e: PointerEvent) => {
      if (!down || Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) > 8) return;
      const rect = element.getBoundingClientRect();
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, 1 - ((e.clientY - rect.top) / rect.height) * 2), camera);
      const hit = ray.intersectObjects(scene.children, true).find((h) => (h.object as THREE.Sprite).isSprite !== true);
      if (!hit) return;
      const r = Math.hypot(hit.point.x, hit.point.z);
      if (r < s.field.radius + 1 || r > s.wall.radius + 4) return;
      const meshes: THREE.InstancedMesh[] = [];
      scene.traverse((o) => void (o.userData.block && meshes.push(o as THREE.InstancedMesh)));
      // The block under the tap: the nearest seat to where it landed, so roofs and steps count too.
      let best: StadiumSeat | null = null;
      let gap = Infinity;
      const bearing = bearingOf(hit.point.x, hit.point.z);
      for (const m of meshes) {
        const b = m.userData.block as Block;
        if (!within(bearing, b.from - 1, b.to + 1)) continue;
        for (const seat of b.seats) {
          const d = Math.hypot(seat.x - hit.point.x, (seat.y + 0.5 - hit.point.y) * 1.5, seat.z - hit.point.z);
          if (d < gap) [best, gap] = [seat, d];
        }
      }
      if (!best) return;
      if ((near || seated) && hit.distance < 45) onSeat(best);
      else onNear(best);
    };
    element.addEventListener("pointerdown", press);
    element.addEventListener("pointerup", lift);
    return () => {
      element.removeEventListener("pointerdown", press);
      element.removeEventListener("pointerup", lift);
    };
  }, [camera, scene, gl, s, seated, near, onSeat, onNear]);
  return null;
}

function usePlace({ stadium: s, seated, near }: Pick<Props, "stadium" | "seated" | "near">): Place {
  return useMemo(() => {
    const stand = near && s.stands.find((t) => t.code === near.stand)!;
    const deep = stand ? stand.banks[stand.banks.length - 1].r + depth(stand.banks[stand.banks.length - 1]) : 0;
    return {
      key: seated?.id ?? (near ? `near ${near.stand} ${near.block}` : ""),
      limit: seated ? [2.9, 1.1] : near ? [0.35, 12] : [Math.PI * 2, 0.6],
      rate: seated ? 0.0035 : near ? 0.004 : 0.004,
      closest: seated ? 0.3 : 0.35,
      goal: (drag, pos, aim, tall) => {
        if (seated) {
          pos.set(seated.x, seated.y + EYE_HEIGHT, seated.z);
          const turned = Math.atan2(pos.x, pos.z) + drag.x;
          const tipped = Math.atan2(-pos.y + 1, Math.hypot(pos.x, pos.z)) + 0.05 + drag.y;
          aim.set(-Math.sin(turned) * Math.cos(tipped), Math.sin(tipped), -Math.cos(turned) * Math.cos(tipped)).multiplyScalar(10).add(pos);
          return tall ? 62 : 74;
        }
        if (near && stand) {
          const bearing = near.bearing + drag.x / RAD * 0.6;
          const first = stand.banks[0];
          const r = THREE.MathUtils.clamp(Math.hypot(near.x, near.z) + drag.y * 25, first.r, deep);
          const y = first.y + ((r - first.r) / first.pitch) * first.rise;
          aim.copy(v(bearing, r, y + 0.6));
          pos.copy(v(bearing, r - 11, y + 5.2));
          return tall ? 44 : 62;
        }
        const from = 205 * RAD - drag.x;
        const high = 0.92 - drag.y * 0.9;
        const far = tall ? 330 : 300;
        pos.set(Math.sin(from) * Math.cos(high) * far, Math.max(12, Math.sin(high) * far), -Math.cos(from) * Math.cos(high) * far);
        aim.set(0, 0, 0);
        return tall ? 50 : 56;
      },
      // Fly in over the field, not through a roof.
      arc: (pos, bump, distance) => {
        if (distance < 60) return void (pos.y += bump * Math.min(1.5, distance * 0.1));
        pos.x *= 1 - bump * 0.5;
        pos.z *= 1 - bump * 0.5;
        pos.y += bump * distance * 0.16;
      },
    };
  }, [s, seated, near]);
}

export default function Stadium3D(props: Props) {
  const { stadium: s, seats, start, seated, near } = props;
  const place = usePlace(props);
  const night = useMemo(() => sunAt(start, s.place.lat, s.place.lon).height < 0, [start, s]);
  const blocks = useMemo(() => {
    const by = Map.groupBy(seats, (x) => `${x.stand} ${x.block}`);
    return s.stands.flatMap((stand) => {
      const n = blocksIn(s, stand);
      const wide = (stand.to - stand.from) / n;
      return Array.from({ length: n }, (_, i): Block => ({ stand, number: i + 1, from: stand.from + wide * i, to: stand.from + wide * (i + 1), seats: by.get(`${stand.code} ${i + 1}`)!, shaded: stand.banks[0].y > 3 }));
    });
  }, [s, seats]);
  const shapes = useMemo(() => ({
    far: mergeGeometries([plane(0.44, 0.42, 0, 0.44, -0.02, -Math.PI / 2 + 0.08), plane(0.44, 0.46, 0, 0.68, 0.2, 0.16)])!,
    close: mergeGeometries([box(0.44, 0.05, 0.4, 0, 0.44, -0.02, 0.08), box(0.44, 0.44, 0.045, 0, 0.69, 0.21, 0.16), box(0.05, 0.42, 0.3, 0.23, 0.21, 0.02)])!,
  }), []);
  const haze = night ? "#10151f" : "#b9c6c4";
  return (
    <Canvas shadows dpr={[1, 1.75]} gl={{ antialias: true, powerPreference: "high-performance" }} camera={{ near: 0.15, far: 900 }} style={{ touchAction: "none" }} onCreated={({ gl }) => Object.assign(gl, { toneMapping: THREE.NeutralToneMapping, toneMappingExposure: night ? 1 : 0.88 })}>
      <Sky night={night} />
      <fog attach="fog" args={[haze, 300, 900]} />
      <Rig place={place} covered={props.covered} />
      <Light stadium={s} start={start} />
      <Ground stadium={s} night={night} />
      {blocks.map((b) => <BlockSeats key={`${b.stand.code} ${b.number}`} block={b} sold={props.sold} picked={props.picked} seated={seated} shapes={shapes} />)}
      {!seated && !near && <Names stadium={s} />}
      <Taps {...props} />
    </Canvas>
  );
}
