"use client";
/* eslint-disable react-hooks/immutability -- three.js objects are changed in place */

import { useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { asset } from "@/lib/asset";
import { columns, opening, place, RAD, RAIL, railed, reach, walk, wallsOf, type Bank, type Circuit, type Roof, type Stadium } from "@/lib/stadium";
import { turning } from "@/lib/race";
import Track from "./track";
import { blades, boards, canvas, cement, dice, mesh as wire, outside, roofing, turf } from "./stadium-textures";

type Point = [number, number];
export const depth = (b: Bank) => b.seats.reduce((n, [, k]) => n + k, 0);
/** How bright a spot is that sees this share of the sky. Light bounces off the field too, so it never goes black. */
export const shade = (sky: number) => 0.4 + 0.6 * Math.min(1, sky * 1.35);
export const spot = (s: Stadium, bearing: number, r: number, y: number) => {
  const { x, z } = place(s, bearing, r);
  return new THREE.Vector3(x, y, z);
};

/** Sweeps an outline of (distance out, height) round part of the bowl. u and v are in metres. */
function sweep(s: Stadium, outline: Point[], from: number, to: number, { smooth = false, light, peaks }: { smooth?: boolean; light?: number[]; /** How many tents the canvas is pulled up into. */ peaks?: number } = {}) {
  const n = peaks ? peaks * 10 : Math.max(1, Math.ceil((to - from) / 1.5));
  const [at, uv, tone, index]: number[][] = [[], [], [], []];
  let round = 0;
  const wide = outline.length;
  for (let i = 0; i <= n; i++) {
    const b = from + ((to - from) * i) / n;
    if (i) round = walk(s, b, outline[0][0]) - walk(s, from, outline[0][0]);
    let along = 0;
    outline.forEach(([r, y], k) => {
      if (k) along += Math.hypot(r - outline[k - 1][0], y - outline[k - 1][1]);
      const p = place(s, b, r);
      // Canvas hangs from a ridge in the middle of each bay down to a seam on each frame.
      const t = peaks ? 1 - Math.abs((((i / n) * peaks) % 1) * 2 - 1) : 0;
      at.push(p.x, y + 2.1 * t ** 0.7, p.z);
      uv.push(round, along);
      const c = (light?.[k] ?? 1) * (peaks ? 0.74 + 0.26 * Math.min(1, t * 5) : 1);
      tone.push(c, c, c);
      if (i && k) {
        const q = i * wide + k;
        // Outlines run outwards, so this way round faces up and into the bowl.
        index.push(q, q - wide, q - 1, q - 1, q - wide, q - wide - 1);
      }
    });
  }
  let g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("color", new THREE.Float32BufferAttribute(tone, 3));
  g.setIndex(index);
  if (!smooth) g = g.toNonIndexed();
  g.computeVertexNormals();
  return smooth ? g.toNonIndexed() : g;
}

/** Closes the end of a sweep, so tiers look solid from the side. */
function cap(s: Stadium, outline: Point[], bearing: number) {
  let g: THREE.BufferGeometry = new THREE.ShapeGeometry(new THREE.Shape(outline.map(([r, y]) => new THREE.Vector2(r, y))));
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const { x, z } = place(s, bearing, p.getX(i));
    p.setXYZ(i, x, p.getY(i), z);
  }
  g.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(p.count * 3).fill(0.75), 3));
  g = g.toNonIndexed();
  g.computeVertexNormals();
  return g;
}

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

/** Straight pieces between two points, all in one draw call. */
export function Beams({ from, to, thick, colour, round, tall = 1 }: { from: THREE.Vector3[]; to: THREE.Vector3[]; thick: number; colour: string; round?: boolean; tall?: number }) {
  const mesh = useRef<THREE.InstancedMesh>(null!);
  const shape = useMemo(() => (round ? new THREE.CylinderGeometry(0.5, 0.5, 1, 14).rotateX(Math.PI / 2) : new THREE.BoxGeometry()), [round]);
  useLayoutEffect(() => {
    const o = new THREE.Object3D();
    from.forEach((a, i) => {
      o.position.lerpVectors(a, to[i], 0.5);
      o.lookAt(to[i]);
      o.scale.set(thick, thick * tall, a.distanceTo(to[i]));
      o.updateMatrix();
      mesh.current.setMatrixAt(i, o.matrix);
    });
    mesh.current.instanceMatrix.needsUpdate = true;
    mesh.current.computeBoundingSphere();
  }, [from, to, thick, tall]);
  return (
    <instancedMesh ref={mesh} args={[shape, undefined, from.length]} castShadow={round} receiveShadow={round}>
      <meshStandardMaterial color={colour} roughness={0.75} metalness={round ? 0 : 0.2} />
    </instancedMesh>
  );
}

const lineAt = (line: Point[], r: number) => {
  for (let i = 1; i < line.length; i++) if (r <= line[i][0]) return line[i - 1][1] + ((line[i][1] - line[i - 1][1]) * (r - line[i - 1][0])) / (line[i][0] - line[i - 1][0]);
  return line[line.length - 1][1];
};

function RoofOver({ stadium: s, roof, seed, night }: { stadium: Stadium; roof: Roof; seed: number; night: boolean }) {
  const made = useMemo(() => {
    const { from, to, line } = roof;
    const [inner, outer] = [line[0], line[line.length - 1]];
    const map = roofing(roof.look, roof.tint);
    const long = line.reduce((n, p, i) => (i ? n + Math.hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1]) : 0), 0);
    map.repeat.set(1 / (roof.look === "solar" ? 12 : 16), 1 / (roof.look === "solar" ? long : 24));
    const ribs: [THREE.Vector3[], THREE.Vector3[]] = [[], []];
    const v = (b: number, r: number, y: number) => spot(s, b, r, y);
    const add = (a: THREE.Vector3, b: THREE.Vector3) => void (ribs[0].push(a), ribs[1].push(b));
    // About 12 metres each. A track's degrees are longer than a bowl's.
    const bays = Math.max(1, Math.round((to - from) / (roof.look === "fabric" ? 7 : 5) * (s.circuit ? s.circuit.per / 1.7 : 1)));
    const bay = (to - from) / bays;
    const peaks = roof.look === "fabric" ? bays : undefined;
    const span = outer[0] - inner[0];
    // Each frame is a flat truss: a top bar on the sheets, a bottom bar under it, and zigzags between.
    const cells = Math.max(3, Math.round(span / 3.5));
    const drop = (t: number) => 0.35 + 1.1 * Math.min(1, t * 2.2);
    for (let b = from; b <= to + 0.01; b += bay)
      for (let i = 0; i < cells; i++) {
        const [t0, t1] = [i / cells, (i + 1) / cells];
        const [r0, r1] = [inner[0] + span * t0, inner[0] + span * t1];
        const [y0, y1] = [lineAt(line, r0) - 0.2, lineAt(line, r1) - 0.2];
        add(v(b, r0, y0), v(b, r1, y1));
        add(v(b, r0, y0 - drop(t0)), v(b, r1, y1 - drop(t1)));
        add(v(b, r0, i % 2 ? y0 : y0 - drop(t0)), v(b, r1, i % 2 ? y1 - drop(t1) : y1));
      }
    // Purlins carry the sheets from frame to frame.
    const rings: [THREE.Vector3[], THREE.Vector3[]] = [[], []];
    for (let t = 0.02; t < 1; t += 2.4 / span)
      for (let b = from; b < to - 0.01; b += bay) {
        const r = inner[0] + span * t;
        const y = lineAt(line, r) - 0.24;
        rings[0].push(v(b, r, y));
        rings[1].push(v(b + bay, r, y));
      }
    const banner = boards(seed);
    banner.repeat.set(1 / 48, 1);
    return {
      top: sweep(s, line, from, to, { smooth: true, peaks }), map, ribs, rings, banner,
      under: sweep(s, line.map(([r, y]): Point => [r, y - 0.12]), from, to, { smooth: true, peaks, light: line.map(([r], i) => 0.95 - 0.35 * (i / (line.length - 1) || (r - inner[0]) / span)) }),
      lip: sweep(s, [[inner[0], inner[1] - 1], [inner[0], inner[1] + 0.2]], from, to),
      lamps: sweep(s, [[inner[0] - 0.1, inner[1] + 0.3], [inner[0] + 0.3, inner[1] + 1.1]], from, to),
      edge: sweep(s, [[outer[0], outer[1] - 0.6], [outer[0], outer[1] + 0.1]], from, to),
    };
  }, [s, roof, seed]);
  const solid = roof.look === "concrete";
  return (
    <>
      <mesh geometry={made.top} castShadow receiveShadow>
        <meshStandardMaterial map={made.map} vertexColors roughness={roof.look === "solar" ? 0.5 : 0.8} side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={made.under}>
        <meshStandardMaterial color={solid ? "#a39e92" : roof.look === "fabric" ? "#e6e4dc" : "#8f938c"} vertexColors roughness={0.9} side={THREE.DoubleSide} emissive={roof.look === "fabric" ? "#8c8a80" : "#3c3e3a"} emissiveIntensity={night ? 0.25 : 0.5} />
      </mesh>
      <mesh geometry={made.lip}>
        <meshStandardMaterial map={made.banner} roughness={0.7} />
      </mesh>
      <mesh geometry={made.lip}>
        <meshStandardMaterial color="#77756d" roughness={0.9} side={THREE.BackSide} />
      </mesh>
      {!s.masts.length && !s.circuit && (
        <mesh geometry={made.lamps}>
          {night ? <meshBasicMaterial color={[3.4, 3.6, 4]} side={THREE.DoubleSide} /> : <meshStandardMaterial color="#c9cdcb" metalness={0.4} roughness={0.4} side={THREE.DoubleSide} />}
        </mesh>
      )}
      <mesh geometry={made.edge}>
        <meshStandardMaterial color="#6d6a62" side={THREE.DoubleSide} />
      </mesh>
      {!solid && <Beams from={made.ribs[0]} to={made.ribs[1]} thick={0.13} colour={s.steel ?? "#4d6157"} />}
      {!solid && <Beams from={made.rings[0]} to={made.rings[1]} thick={0.09} colour={s.steel ?? "#4d6157"} />}
    </>
  );
}

const [cols, rows] = [8, 6];
function Floodlight({ at: [x, z, h], night }: { at: [number, number, number]; night: boolean }) {
  const lamps = useRef<THREE.InstancedMesh>(null!);
  const glow = useMemo(() => canvas(128, 128, (g) => {
    const f = g.createRadialGradient(64, 64, 2, 64, 64, 64);
    f.addColorStop(0, "rgb(255 255 255 / 1)");
    f.addColorStop(0.16, "rgb(225 235 255 / 0.5)");
    f.addColorStop(1, "rgb(200 220 255 / 0)");
    g.fillStyle = f;
    g.fillRect(0, 0, 128, 128);
  }), []);
  useLayoutEffect(() => {
    const o = new THREE.Object3D();
    for (let i = 0; i < cols * rows; i++) {
      o.position.set(((i % cols) - (cols - 1) / 2) * 1.15, (Math.floor(i / cols) - (rows - 1) / 2) * 1.25, 0.32);
      o.updateMatrix();
      lamps.current.setMatrixAt(i, o.matrix);
    }
    lamps.current.computeBoundingSphere();
  }, []);
  return (
    <group position={[x, h, z]} rotation-y={Math.atan2(-x, -z)}>
      <group rotation-x={0.32}>
        {[...Array(rows)].map((_, i) => (
          <mesh key={i} position={[0, (i - (rows - 1) / 2) * 1.25, 0]}>
            <boxGeometry args={[cols * 1.15 + 0.4, 0.16, 0.2]} />
            <meshStandardMaterial color="#83807a" />
          </mesh>
        ))}
        {[-1, 0, 1].map((i) => (
          <mesh key={i} position={[i * 4.4, 0, -0.15]}>
            <boxGeometry args={[0.2, rows * 1.25 + 0.4, 0.2]} />
            <meshStandardMaterial color="#83807a" />
          </mesh>
        ))}
        <instancedMesh ref={lamps} args={[undefined, undefined, cols * rows]}>
          <cylinderGeometry args={[0.46, 0.34, 0.4, 12]} onUpdate={(g) => g.userData.lies || (g.rotateX(Math.PI / 2), (g.userData.lies = true))} />
          {night ? <meshBasicMaterial color={[4, 4.2, 4.6]} /> : <meshStandardMaterial color="#d3d7d6" metalness={0.5} roughness={0.3} />}
        </instancedMesh>
      </group>
      {night && (
        <sprite scale={[46, 46, 1]} position={[0, 0, 1]}>
          <spriteMaterial map={glow} blending={THREE.AdditiveBlending} depthWrite={false} transparent opacity={0.75} fog={false} />
        </sprite>
      )}
    </group>
  );
}

/** Everything that never changes inside the walls. */
export function Ground({ stadium: s, night }: { stadium: Stadium; night: boolean }) {
  const half = s.field.radius + (s.stretch?.by ?? 0) + 3;
  const made = useMemo(() => {
    const v = (b: number, r: number, y: number) => spot(s, b, r, y);
    const join = (g: THREE.BufferGeometry[]) => mergeGeometries(g.map((x) => {
      if (!x.attributes.uv) x.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(x.attributes.position.count * 2), 2));
      return x;
    }))!;
    const tiers = s.stands.flatMap((stand) => {
      const line = terrace(stand.banks);
      const middle = (stand.from + stand.to) / 2;
      // One reading per row is enough; the light changes with depth, not along the row.
      let last = 1;
      const light = line.map(([r, y], i) => (i % 2 ? (last = shade(opening(s, { ...place(s, middle, r), y })) * 0.95) : last * 0.86));
      return [sweep(s, line, stand.from, stand.to, { light }), cap(s, line, stand.from), cap(s, line, stand.to)];
    });
    const uppers = s.stands.filter(railed);
    const front = (y0: number, y1: number, out = RAIL.out) => uppers.map((t) => sweep(s, [[t.banks[0].r - out, t.banks[0].y + y0], [t.banks[0].r - out, t.banks[0].y + y1]], t.from, t.to));
    const glass = s.stands.filter((t) => depth(t.banks[0]) < 5).map((t) => {
      const back = t.banks[0].r + depth(t.banks[0]) * t.banks[0].pitch - 0.4;
      return sweep(s, [[back, t.banks[0].y + 0.9], [back, t.banks[0].y + 3]], t.from, t.to);
    });
    // Four floors of openings, however tall the wall is.
    const outer = wallsOf(s);
    const wall = join(outer.map((w) => {
      const g = sweep(s, [[w.r, 0], [w.r, w.tall]], w.from, w.to, { smooth: true });
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 7, (uv.getY(i) / w.tall) * Math.max(1, Math.round(w.tall / 4)) / 4);
      return g;
    }));
    // Where the stands stop, or the next one isn't as deep, you see the side of the building.
    const ends = outer.flatMap((w) => [w.from, w.to].filter((b) => w.r - w.inner > 3 && !outer.some((o) => o !== w && o.r > w.r - 0.5 && [o.from, o.to].some((c) => Math.abs((((c - b) % 360) + 540) % 360 - 180) < 0.01)))
      .map((b) => cap(s, [[w.inner, 0], [w.r, 0], [w.r, w.tall], [w.inner, Math.min(w.tall, 5)], [w.inner, 0]], b)));
    const fence = s.field.radius + 1.4;
    const posts: [THREE.Vector3[], THREE.Vector3[]] = [[], []];
    const count = s.circuit ? 0 : Math.round((2 * Math.PI * s.field.radius + 4 * (s.stretch?.by ?? 0)) / 3);
    for (let i = 0; i < count; i++) {
      const [b, c] = [(i * 360) / count, ((i + 1) * 360) / count];
      posts[0].push(v(b, fence, 0), v(b, fence, 2.3));
      posts[1].push(v(b, fence, 2.3), v(c, fence, 2.3));
    }
    const cols = columns(s);
    const masts: [THREE.Vector3[], THREE.Vector3[]] = [[], []];
    for (const [x, z, h] of s.masts) {
      const foot = (i: number, y: number) => {
        const w = 2.6 - 1.5 * (y / h);
        return new THREE.Vector3(x + (i === 0 || i === 3 ? -w : w), y, z + (i < 2 ? -w : w));
      };
      for (let y = 0; y < h - 3; y += 4)
        for (let i = 0; i < 4; i++) {
          masts[0].push(foot(i, y), foot(i, y), foot(i, y), foot((i + 1) % 4, y));
          masts[1].push(foot(i, y + 4), foot((i + 1) % 4, y + 4), foot((i + 1) % 4, y), foot(i, y + 4));
        }
    }
    const [bank, ring] = [boards(2), boards(5)];
    bank.repeat.set(1 / 40, 1);
    ring.repeat.set(1 / 30, 1);
    const [facade, net, stain] = [outside(), wire(), cement()];
    net.repeat.set(1 / 0.4, 1 / 0.4);
    stain.repeat.set(1 / 6, 1 / 6);
    const cricket = s.sport === "cricket";
    const line = cricket ? s.field.rope : 0;
    return {
      tiers: join([...tiers, ...ends]), wall, posts, masts, bank, ring, facade, net, stain,
      fascia: uppers.length ? join(front(-0.75, 0.35)) : null,
      rails: uppers.length ? join(RAIL.bars.flatMap(([low, high]) => front(low, high))) : null,
      glass: glass.length ? join(glass) : null,
      edge: s.circuit ? null : {
        mesh: sweep(s, [[fence, 0.05], [fence, 2.3]], 0, 360),
        lip: sweep(s, [[s.field.radius, 0], [s.field.radius + 0.3, 0.5], [s.field.radius + 2.6, 0.5]], 0, 360),
        hoarding: sweep(s, [[s.field.radius - 0.5, 0], [s.field.radius - 0.2, 0.95]], 0, 360),
        field: field(s),
      },
      rope: cricket ? sweep(s, [[line - 0.28, 0.02], [line, 0.34], [line + 0.28, 0.02]], 0, 360, { smooth: true }) : null,
      poles: [cols.map((c) => new THREE.Vector3(c.x, 0, c.z)), cols.map((c) => new THREE.Vector3(c.x, c.to, c.z))],
    };
  }, [s]);
  const [grass, fine] = useMemo(() => {
    const fine = blades();
    fine.colorSpace = THREE.NoColorSpace;
    fine.repeat.set(half / 1.6, half / 1.6);
    return [s.circuit ? null : turf(s, half), fine];
  }, [s, half]);
  return (
    <>
      {made.edge && (
        <>
          <mesh rotation-x={-Math.PI / 2} position-y={-0.06} receiveShadow>
            <circleGeometry args={[reach(s) + 10, 72]} />
            <meshStandardMaterial color="#8d877b" map={made.stain} roughness={1} />
          </mesh>
          <mesh geometry={made.edge.field} receiveShadow>
            <meshStandardMaterial map={grass} bumpMap={fine} bumpScale={1.2} roughness={1} envMapIntensity={0.7} />
          </mesh>
          <mesh geometry={made.edge.lip} receiveShadow>
            <meshStandardMaterial color="#a39d90" roughness={0.95} side={THREE.DoubleSide} />
          </mesh>
          <mesh geometry={made.edge.hoarding} castShadow receiveShadow>
            <meshStandardMaterial map={made.ring} roughness={0.6} emissive="#ffffff" emissiveMap={made.ring} emissiveIntensity={night ? 0.55 : 0.08} />
          </mesh>
          <mesh geometry={made.edge.hoarding}>
            <meshStandardMaterial color="#34363a" roughness={0.9} side={THREE.BackSide} />
          </mesh>
          <mesh geometry={made.edge.mesh}>
            <meshStandardMaterial map={made.net} transparent depthWrite={false} side={THREE.DoubleSide} opacity={0.6} />
          </mesh>
          <Beams from={made.posts[0]} to={made.posts[1]} thick={0.055} colour="#4b6b56" />
        </>
      )}
      <mesh geometry={made.tiers} castShadow receiveShadow>
        <meshStandardMaterial color="#b9b4a8" map={made.stain} vertexColors roughness={0.95} side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={made.wall} castShadow receiveShadow>
        <meshStandardMaterial map={made.facade} roughness={0.95} side={THREE.DoubleSide} />
      </mesh>
      {made.rope && (
        <mesh geometry={made.rope} castShadow>
          <meshStandardMaterial color="#eeebe2" roughness={0.8} side={THREE.DoubleSide} />
        </mesh>
      )}
      {made.fascia && (
        <mesh geometry={made.fascia} receiveShadow>
          <meshStandardMaterial map={made.bank} roughness={0.7} side={THREE.DoubleSide} />
        </mesh>
      )}
      {made.rails && (
        <mesh geometry={made.rails}>
          <meshStandardMaterial color="#9ba19c" metalness={0.5} roughness={0.5} side={THREE.DoubleSide} />
        </mesh>
      )}
      {made.glass && (
        <mesh geometry={made.glass}>
          <meshStandardMaterial color="#1d2a30" roughness={0.08} metalness={0.3} side={THREE.DoubleSide} />
        </mesh>
      )}
      {made.poles[0].length > 0 && <Beams from={made.poles[0]} to={made.poles[1]} thick={0.6} colour="#bbb5a8" round />}
      {made.masts[0].length > 0 && <Beams from={made.masts[0]} to={made.masts[1]} thick={0.2} colour={s.mast ?? "#8f7b70"} />}
      {s.masts.map((m) => <Floodlight key={`${m[0]} ${m[1]}`} at={m} night={night} />)}
      {s.roofs.map((r, i) => <RoofOver key={`${r.from} ${r.line[0][0]}`} stadium={s} roof={r} seed={i * 3 + 1} night={night} />)}
      {s.circuit ? <Track stadium={s} /> : s.sport === "cricket" ? <Wickets turn={s.field.turn} /> : <Goals stadium={s} />}
    </>
  );
}

/** The playing surface, cut to the shape of the bowl. */
function field(s: Stadium) {
  const half = s.field.radius + (s.stretch?.by ?? 0) + 3;
  const [at, uv, index]: number[][] = [[0, 0, 0], [0.5, 0.5], []];
  const n = 180;
  for (let i = 0; i <= n; i++) {
    const { x, z } = place(s, (i * 360) / n, s.field.radius);
    at.push(x, 0, z);
    uv.push(0.5 + x / (2 * half), 0.5 - z / (2 * half));
    if (i) index.push(0, i + 1, i);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

function Wickets({ turn }: { turn: number }) {
  return (
    <group rotation-y={-turn * RAD}>
      {[-10.06, 10.06].flatMap((z) => [-0.11, 0, 0.11].map((x) => (
        <mesh key={`${x} ${z}`} position={[x, 0.36, z]}>
          <cylinderGeometry args={[0.022, 0.022, 0.71, 8]} />
          <meshStandardMaterial color="#e9d9a8" />
        </mesh>
      )))}
    </group>
  );
}

function Goals({ stadium: s }: { stadium: Stadium }) {
  const [net, bars] = useMemo(() => {
    const L = (s.field.pitch?.[0] ?? 105) / 2;
    const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    const bars: [THREE.Vector3[], THREE.Vector3[]] = [[], []];
    const net = wire();
    net.repeat.set(24, 8);
    for (const e of [-L, L]) {
      bars[0].push(v(-3.66, 0, e), v(3.66, 0, e), v(-3.66, 2.44, e));
      bars[1].push(v(-3.66, 2.44, e), v(3.66, 2.44, e), v(3.66, 2.44, e));
    }
    return [net, bars];
  }, [s]);
  const L = (s.field.pitch?.[0] ?? 105) / 2;
  return (
    <group rotation-y={-s.field.turn * RAD}>
      <Beams from={bars[0]} to={bars[1]} thick={0.12} colour="#ffffff" />
      {[-1, 1].map((e) => (
        <mesh key={e} position={[0, 1.22, e * (L + 1)]} rotation-x={e * -0.6}>
          <planeGeometry args={[7.3, 2.9]} />
          <meshStandardMaterial map={net} color="#ffffff" transparent opacity={0.5} side={THREE.DoubleSide} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}

/** Mown grass along a track, and the hard run-off outside its bends. */
function verges(g: CanvasRenderingContext2D, c: Circuit) {
  const bend = turning(c.line);
  const loop = (wide: number, ink: string) => {
    g.beginPath();
    c.line.forEach(([x, z]) => g.lineTo(x, z));
    g.closePath();
    g.lineWidth = wide;
    g.strokeStyle = ink;
    g.stroke();
  };
  loop(74, "#6f7f45");
  g.fillStyle = "#99948a";
  c.line.forEach(([x, z], i) => {
    if (bend[i] < 1 / 160) return;
    g.beginPath();
    g.arc(x, z, 27, 0, 2 * Math.PI);
    g.fill();
  });
  loop(26, "#77854b");
  loop(18, "#8f8b82");
}

type Around = { houses: number[][]; roads: number[][]; greens: number[][]; water: number[][]; trees: number[] };

/** The real streets and buildings outside, from OpenStreetMap, with made-up city beyond them. */
export function Surroundings({ stadium: s, night }: { stadium: Stadium; night: boolean }) {
  // As far as the map goes, a little more than REACH in tools/around.py.
  const REACH = s.circuit ? 1120 : 540;
  const [around, setAround] = useState<Around | null>(null);
  const { gl, invalidate } = useThree();
  useEffect(() => {
    let gone = false;
    fetch(asset(`around/${s.id}.json`)).then((r) => (r.ok ? r.json() : null)).then((d) => gone || setAround(d)).catch(() => {});
    return () => void (gone = true);
  }, [s]);
  useEffect(() => {
    gl.shadowMap.needsUpdate = true;
    invalidate();
  }, [around, gl, invalidate]);

  const made = useMemo(() => {
    const a = around ?? { houses: [], roads: [], greens: [], water: [], trees: [] };
    const size = s.circuit ? 4096 : 2048;
    const land = canvas(size, size, (g) => {
      const roll = dice(5);
      g.fillStyle = "#8b8779";
      g.scale(size / 2048, size / 2048);
      g.fillRect(0, 0, 2048, 2048);
      for (let i = 0; i < 5000; i++) {
        g.fillStyle = ["#7d8060", "#9a9484", "#858069", "#a09a8c"][i % 4] + "55";
        g.fillRect(roll() * 2048, roll() * 2048, 6 + roll() * 40, 6 + roll() * 40);
      }
      g.translate(1024, 1024);
      g.scale(1024 / REACH, 1024 / REACH);
      const trace = (p: number[]) => {
        g.beginPath();
        for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]);
      };
      g.lineJoin = g.lineCap = "round";
      for (const [ink, areas] of [["#5f7143", a.greens], ["#54696a", a.water]] as const)
        for (const p of areas) {
          trace(p);
          g.fillStyle = ink;
          g.fill();
        }
      for (const [ink, more] of [["#a8a294", 3], ["#5c5b58", 0]] as const)
        for (const [w, ...p] of a.roads) {
          trace(p);
          g.strokeStyle = ink;
          g.lineWidth = w + more;
          g.stroke();
        }
      if (s.circuit) verges(g, s.circuit);
      g.strokeStyle = "rgb(235 230 215 / 0.7)";
      g.lineWidth = 0.3;
      g.setLineDash([3, 5]);
      for (const [w, ...p] of a.roads) {
        if (w < 9) continue;
        trace(p);
        g.stroke();
      }
    });
    const roll = dice(17);
    const tint = new THREE.Color();
    const walls: THREE.BufferGeometry[] = [];
    const roofs: THREE.BufferGeometry[] = [];
    for (const [h, ...p] of a.houses) {
      const ring = Array.from({ length: p.length / 2 }, (_, i) => new THREE.Vector2(p[i * 2], p[i * 2 + 1]));
      tint.set(["#d9d2c3", "#cfc6b4", "#e4dfd4", "#c4b8a4", "#d6c3ae", "#bfc3c2"][Math.floor(roll() * 6)]).multiplyScalar(0.85 + roll() * 0.2);
      const [at, uv, tone]: number[][] = [[], [], []];
      ring.forEach((b, i) => {
        const c = ring[(i + 1) % ring.length];
        const w = b.distanceTo(c);
        for (const [q, y, u] of [[b, 0, 0], [c, 0, w], [c, h, w], [b, 0, 0], [c, h, w], [b, h, 0]] as const) {
          at.push(q.x, y, q.y);
          uv.push(u / 3.6, y / 3.3);
          tone.push(tint.r, tint.g, tint.b);
        }
      });
      const wall = new THREE.BufferGeometry();
      wall.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
      wall.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      wall.setAttribute("color", new THREE.Float32BufferAttribute(tone, 3));
      wall.computeVertexNormals();
      walls.push(wall);
      const top = new THREE.ShapeGeometry(new THREE.Shape(ring.map((q) => new THREE.Vector2(q.x, -q.y)))).rotateX(-Math.PI / 2).translate(0, h, 0).toNonIndexed();
      const count = top.attributes.position.count;
      top.setAttribute("normal", new THREE.Float32BufferAttribute(Array.from({ length: count }, () => [0, 1, 0]).flat(), 3));
      tint.multiplyScalar(0.82 + roll() * 0.2);
      top.setAttribute("color", new THREE.Float32BufferAttribute(Array.from({ length: count }, () => tint.toArray()).flat(), 3));
      roofs.push(top);
    }
    // Four sides of a room: a dark window in a painted wall. A few are lit at night.
    const windows = (lit: boolean) => canvas(256, 256, (g) => {
      const roll = dice(3);
      g.fillStyle = lit ? "#000" : "#fff";
      g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 16; i++) {
        const [x, y] = [(i % 4) * 64, Math.floor(i / 4) * 64];
        g.fillStyle = lit ? (roll() < 0.3 ? ["#ffd48a", "#ffe9c4", "#d9e6ff"][i % 3] : "#000") : "#4d565a";
        g.fillRect(x + 16, y + 16, 32, 28);
        if (lit) continue;
        g.fillStyle = "rgb(0 0 0 / 0.18)";
        g.fillRect(x, y + 60, 64, 4);
      }
    }, true);
    const [glass, lit] = [windows(false), windows(true)];
    for (const t of [glass, lit]) t.repeat.set(0.25, 0.25);
    // Further than the map goes: plain blocks fading into the haze.
    // The track is out among fields, not in a city.
    const far = Array.from({ length: s.circuit ? 500 : 1700 }, () => {
      const [b, r] = [roll() * 2 * Math.PI, REACH + 20 + 2600 * roll() ** 1.4];
      const h = 7 + roll() * 12 + (roll() < 0.06 ? 20 + roll() * 45 : 0);
      return { x: r * Math.sin(b), z: r * Math.cos(b), w: 12 + roll() * 26, d: 12 + roll() * 26, h, turn: roll() * 3, tone: 0.62 + roll() * 0.3 };
    });
    const woods = Array.from({ length: 1500 }, () => {
      const [b, r] = [roll() * 2 * Math.PI, REACH + 1800 * roll() ** 1.3];
      return [r * Math.sin(b), r * Math.cos(b)];
    });
    const near = Array.from({ length: a.trees.length / 2 }, (_, i) => [a.trees[i * 2], a.trees[i * 2 + 1]]);
    const trees = near.map(([x, z]) => ({ x, z, size: 4 + roll() * 4.5, tone: roll(), turn: roll() * 6 }));
    const wood = woods.map(([x, z]) => ({ x, z, size: 7 + roll() * 9, tone: roll(), turn: roll() * 6 }));
    return { land, walls: walls.length ? mergeGeometries(walls) : null, roofs: roofs.length ? mergeGeometries(roofs) : null, glass, lit, far, trees, wood };
  }, [around, s, REACH]);

  const blocks = useRef<THREE.InstancedMesh>(null!);
  const leaves = useRef<THREE.InstancedMesh>(null!);
  const copses = useRef<THREE.InstancedMesh>(null!);
  const [crown, blob] = useMemo(() => [treetop(4), treetop(1)], []);
  useLayoutEffect(() => {
    const o = new THREE.Object3D();
    const c = new THREE.Color();
    made.far.forEach((b, i) => {
      o.position.set(b.x, b.h / 2, b.z);
      o.rotation.set(0, b.turn, 0);
      o.scale.set(b.w, b.h, b.d);
      o.updateMatrix();
      blocks.current.setMatrixAt(i, o.matrix);
      blocks.current.setColorAt(i, c.setRGB(b.tone, b.tone * 0.98, b.tone * 0.93));
    });
    for (const [mesh, some] of [[leaves.current, made.trees], [copses.current, made.wood]] as const) some.forEach((t, i) => {
      o.position.set(t.x, 0, t.z);
      o.rotation.set(0, t.turn, 0);
      o.scale.set(t.size, t.size * (0.85 + t.tone * 0.4), t.size);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      mesh.setColorAt(i, c.setHSL(0.23 + t.tone * 0.07, 0.42, 0.17 + t.tone * 0.1));
    });
    for (const m of [blocks.current, leaves.current, copses.current]) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true; // none until something is planted
      m.computeBoundingSphere();
    }
  }, [made]);
  const paint = useMemo(() => roofing("concrete"), []);
  return (
    <>
      <mesh rotation-x={-Math.PI / 2} position-y={-0.5}>
        <circleGeometry args={[5200, 64]} />
        <meshStandardMaterial color="#7f8069" roughness={1} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position-y={-0.12} receiveShadow>
        <planeGeometry args={[REACH * 2, REACH * 2]} />
        <meshStandardMaterial map={made.land} roughness={1} />
      </mesh>
      {made.walls && (
        <mesh geometry={made.walls} castShadow receiveShadow>
          <meshStandardMaterial map={made.glass} vertexColors roughness={0.85} side={THREE.DoubleSide} emissive={night ? "#ffffff" : "#000000"} emissiveMap={made.lit} emissiveIntensity={0.7} />
        </mesh>
      )}
      {made.roofs && (
        <mesh geometry={made.roofs} receiveShadow>
          <meshStandardMaterial vertexColors roughness={0.95} side={THREE.DoubleSide} />
        </mesh>
      )}
      <instancedMesh key={`far ${made.far.length}`} ref={blocks} args={[undefined, undefined, made.far.length]}>
        <boxGeometry />
        <meshStandardMaterial map={paint} roughness={0.95} />
      </instancedMesh>
      <instancedMesh key={`trees ${made.trees.length}`} ref={leaves} args={[crown, undefined, made.trees.length]} castShadow>
        <meshStandardMaterial vertexColors roughness={1} />
      </instancedMesh>
      <instancedMesh ref={copses} args={[blob, undefined, made.wood.length]}>
        <meshStandardMaterial vertexColors roughness={1} />
      </instancedMesh>
    </>
  );
}

/** A trunk and a lumpy crown about two metres across at size one, darker underneath. */
function treetop(parts: number) {
  const roll = dice(29);
  const lumps = [[0, 1.2, 0, parts > 1 ? 0.76 : 0.95], [0.55, 1.05, 0.15, 0.5], [-0.5, 1.1, 0.25, 0.52], [0.1, 1.0, -0.55, 0.5], [-0.15, 1.6, -0.1, 0.45]].slice(0, parts).map(([x, y, z, r], n) => {
    // There are thousands of trees, so only the biggest lump is round.
    const g = new THREE.IcosahedronGeometry(r, n ? 0 : 1);
    const p = g.attributes.position;
    const bump = new Map<string, number>();
    for (let i = 0; i < p.count; i++) {
      const key = `${p.getX(i).toFixed(3)} ${p.getY(i).toFixed(3)} ${p.getZ(i).toFixed(3)}`;
      const k = bump.get(key) ?? 0.82 + roll() * 0.36;
      bump.set(key, k);
      p.setXYZ(i, p.getX(i) * k + x, p.getY(i) * k * 0.85 + y, p.getZ(i) * k + z);
    }
    // Joined up, so the few faces it has are shaded as one soft lump.
    g.deleteAttribute("normal");
    g.deleteAttribute("uv");
    const soft = mergeVertices(g, 1e-3);
    soft.computeVertexNormals();
    return soft;
  });
  const trunk = new THREE.CylinderGeometry(0.06, 0.09, 1, 5, 1, true).translate(0, 0.5, 0);
  trunk.deleteAttribute("uv");
  const g = mergeGeometries([...lumps, trunk])!;
  const p = g.attributes.position;
  const tone = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) tone.fill(0.35 + 0.75 * Math.min(1, Math.max(0, (p.getY(i) - 0.6) / 1.3)) * (0.8 + roll() * 0.3), i * 3, i * 3 + 3);
  g.setAttribute("color", new THREE.BufferAttribute(tone, 3));
  return g;
}

