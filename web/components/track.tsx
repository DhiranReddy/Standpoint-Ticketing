"use client";

import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { lap, place, RAD, type Stadium } from "@/lib/stadium";
import { pace, turning } from "@/lib/race";
import { reducedMotion } from "./rig";
import { boards, canvas, cement, mesh as wire, roofing } from "./stadium-textures";

type Point = [number, number];

/** A flat strip along the track, from one distance off its middle to another. Positive is the driver's right. */
function ribbon(line: Point[], left: number, right: number, y: number, keep: (i: number) => boolean = () => true) {
  const n = line.length;
  const [at, uv, index]: number[][] = [[], [], []];
  let along = 0;
  for (let i = 0; i <= n; i++) {
    const [a, p, b] = [line[(i + n - 1) % n], line[i % n], line[(i + 1) % n]];
    if (i) along += Math.hypot(p[0] - a[0], p[1] - a[1]);
    const unit = ([x0, z0]: Point, [x1, z1]: Point) => {
      const long = Math.hypot(x1 - x0, z1 - z0);
      return [(x1 - x0) / long, (z1 - z0) / long];
    };
    const [u, v] = [unit(a, p), unit(p, b)];
    const [dx, dz] = [u[0] + v[0], u[1] + v[1]];
    const size = Math.hypot(dx, dz);
    for (const off of [left, right]) {
      at.push(p[0] - (dz / size) * off, y, p[1] + (dx / size) * off);
      uv.push(along, off);
    }
    if (i && keep(i - 1)) index.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i, 2 * i - 1, 2 * i + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** The road, its kerbs and lines, the fences in front of the stands and the garages. */
export default function Track({ stadium: s }: { stadium: Stadium }) {
  const c = s.circuit!;
  const made = useMemo(() => {
    const half = c.width / 2;
    const bend = turning(c.line);
    const kerb = canvas(64, 16, (g) => {
      g.fillStyle = "#e9e6df";
      g.fillRect(0, 0, 64, 16);
      g.fillStyle = "#b8302c";
      g.fillRect(0, 0, 32, 16);
    }, true);
    kerb.repeat.set(1 / 4, 1);
    // Darker down the middle, where the rubber goes.
    const road = canvas(256, 256, (g) => {
      g.fillStyle = "#5b5a59";
      g.fillRect(0, 0, 256, 256);
      const worn = g.createLinearGradient(0, 0, 0, 256);
      for (const [t, a] of [[0, 0], [0.25, 0.1], [0.5, 0.42], [0.75, 0.1], [1, 0]]) worn.addColorStop(t, `rgb(20 20 22 / ${a})`);
      g.fillStyle = worn;
      g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 900; i++) {
        g.fillStyle = i % 2 ? "rgb(255 255 255 / 0.035)" : "rgb(0 0 0 / 0.06)";
        g.fillRect((i * 97) % 256, (i * 53) % 256, 10 + (i % 23), 1);
      }
    }, true);
    road.repeat.set(1 / 60, 1 / c.width);
    road.offset.set(0, 0.5);
    const fence = { at: [] as THREE.BufferGeometry[], wall: [] as THREE.BufferGeometry[] };
    for (const { from, to } of c.runs) {
      const upright = (r: number, y0: number, y1: number) => {
        const [p, q] = [place(s, from, r), place(s, to, r)];
        const long = (to - from) * c.per;
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute([p.x, y0, p.z, q.x, y0, q.z, q.x, y1, q.z, p.x, y0, p.z, q.x, y1, q.z, p.x, y1, p.z], 3));
        // Read from the track, so the words run the other way from the seats.
        g.setAttribute("uv", new THREE.Float32BufferAttribute([long, 0, 0, 0, 0, y1 - y0, long, 0, 0, y1 - y0, long, y1 - y0], 2));
        g.computeVertexNormals();
        return g;
      };
      fence.wall.push(upright(95, 0, 1.1));
      fence.at.push(upright(95.1, 1.1, 3.4));
    }
    const signs = boards(5);
    signs.repeat.set(1 / 40, 1 / 1.1);
    const net = wire();
    net.repeat.set(1 / 0.6, 1 / 0.6);
    const stain = cement();
    stain.repeat.set(1 / 8, 1 / 8);
    // Two garages, with their doors up, under two floors of glass and balconies.
    const facade = canvas(256, 256, (g) => {
      const box = (colour: string, x: number, y: number, w: number, h: number) => { g.fillStyle = colour; g.fillRect(x, y, w, h); };
      box("#e4e2db", 0, 0, 256, 256);
      for (const y of [22, 98]) {
        box("#39505c", 0, y, 256, 44);
        box("#5d7886", 0, y, 256, 12);
        for (let x = 0; x < 256; x += 32) box("#d3d2cb", x, y, 3, 44);
        box("#b9bab6", 0, y + 46, 256, 3);
      }
      for (const x of [10, 138]) {
        box("#23262a", x, 176, 108, 80);
        box("#8f959a", x, 176, 108, 12);
        box("#f1efe9", x + 8, 196, 92, 26);
        box("#4a4e53", x + 8, 226, 92, 30);
      }
      box("#1f4d86", 0, 158, 256, 12);
    }, true);
    facade.repeat.set(c.pits.long / 13, 1);
    const tight = (i: number) => {
      const [[ax, az], [bx, bz]] = [c.line[i], c.line[(i + 1) % c.line.length]];
      return Math.hypot(bx - ax, bz - az) < 40 && Math.max(bend[i], bend[(i + 1) % bend.length]) > 1 / 220;
    };
    // Chequers across the road, two thirds of the way up the main straight.
    const [p, q] = [new THREE.Vector2(7.1, -235.2), new THREE.Vector2(92.5, 0.3)];
    const flag = canvas(128, 16, (g) => {
      for (let i = 0; i < 32; i++) {
        g.fillStyle = (i + Math.floor(i / 16)) % 2 ? "#141414" : "#efefef";
        g.fillRect((i % 16) * 8, i < 16 ? 0 : 8, 8, 8);
      }
    });
    return {
      road: ribbon(c.line, -half, half, 0.05),
      edges: mergeGeometries([ribbon(c.line, -half + 0.15, -half + 0.4, 0.08), ribbon(c.line, half - 0.4, half - 0.15, 0.08)]),
      kerbs: mergeGeometries([ribbon(c.line, -half - 1.4, -half, 0.09, tight), ribbon(c.line, half, half + 1.4, 0.09, tight)]),
      wall: mergeGeometries(fence.wall), fence: mergeGeometries(fence.at),
      kerb, tar: road, signs, net, stain, facade, flag, sheets: roofing("pale"),
      start: { x: (p.x + q.x) / 2, z: (p.y + q.y) / 2, turn: Math.atan2(p.x - q.x, p.y - q.y) },
    };
  }, [s, c]);
  const { at, long, deep, along } = c.pits;
  return (
    <>
      <mesh geometry={made.road} receiveShadow>
        <meshStandardMaterial map={made.tar} roughness={0.92} side={THREE.DoubleSide} polygonOffset polygonOffsetFactor={-1} polygonOffsetUnits={-2} />
      </mesh>
      <mesh geometry={made.edges}>
        <meshStandardMaterial color="#ece9e2" roughness={0.8} side={THREE.DoubleSide} polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-6} />
      </mesh>
      <mesh geometry={made.kerbs} receiveShadow>
        <meshStandardMaterial map={made.kerb} roughness={0.8} side={THREE.DoubleSide} polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-6} />
      </mesh>
      <mesh position={[made.start.x, 0.1, made.start.z]} rotation={[-Math.PI / 2, 0, made.start.turn]}>
        <planeGeometry args={[c.width - 0.8, 1.6]} />
        <meshStandardMaterial map={made.flag} polygonOffset polygonOffsetFactor={-3} polygonOffsetUnits={-8} />
      </mesh>
      <mesh geometry={made.wall} castShadow receiveShadow>
        <meshStandardMaterial map={made.signs} roughness={0.7} side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={made.fence}>
        <meshStandardMaterial map={made.net} transparent depthWrite={false} opacity={0.5} side={THREE.DoubleSide} />
      </mesh>
      <group position={[at[0], 0, at[1]]} rotation-y={-along * RAD}>
        <mesh position-y={0.02} receiveShadow>
          <boxGeometry args={[deep + 44, 0.04, long + 60]} />
          <meshStandardMaterial map={made.stain} color="#8f8c85" roughness={1} />
        </mesh>
        <mesh position-y={6.5} castShadow receiveShadow>
          <boxGeometry args={[deep, 13, long]} />
          <meshStandardMaterial map={made.facade} roughness={0.8} />
        </mesh>
        <mesh position={[-3, 13.6, 0]} castShadow receiveShadow>
          <boxGeometry args={[deep + 12, 0.7, long + 6]} />
          <meshStandardMaterial map={made.sheets} color="#f0eee8" roughness={0.7} />
        </mesh>
        {/* The wall teams lean over, between the pit lane and the straight. */}
        <mesh position={[-deep / 2 - 12, 0.55, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.5, 1.1, long]} />
          <meshStandardMaterial color="#d8d5cc" roughness={0.9} />
        </mesh>
      </group>
      <Cars stadium={s} />
    </>
  );
}

/** Ten made-up teams, two cars each. */
const TEAMS = ["#c8202c", "#1d3f8f", "#e8e6e0", "#e77a16", "#137a5c", "#20242b", "#e4c21c", "#4fa3d9", "#8a1f58", "#8fb63a"];

/** Pointing along +z, on the ground, about 5.4 metres long. Parts that aren't team-coloured are dark. */
function car() {
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, tone: number) => {
    const flat = g.index ? g.toNonIndexed() : g;
    flat.deleteAttribute("uv");
    flat.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(flat.attributes.position.count * 3).fill(tone), 3));
    parts.push(flat);
  };
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, tone = 1) => add(new THREE.BoxGeometry(w, h, d).translate(x, y, z), tone);
  box(1.5, 0.06, 3.4, 0, 0.1, -0.2, 0.08);
  // Nose, tub and engine cover: one tapering body.
  add(new THREE.CylinderGeometry(0.16, 0.42, 2.3, 8).rotateX(Math.PI / 2).scale(1, 0.75, 1).translate(0, 0.42, 1.35), 1);
  add(new THREE.CylinderGeometry(0.42, 0.2, 2.5, 8).rotateX(Math.PI / 2).scale(1, 1.15, 1).translate(0, 0.52, -0.9), 1);
  box(0.56, 0.4, 1.7, 0.56, 0.36, -0.45);
  box(0.56, 0.4, 1.7, -0.56, 0.36, -0.45);
  box(0.12, 0.34, 1.1, 0, 0.98, -1.1);
  box(1.9, 0.06, 0.5, 0, 0.16, 2.55);
  box(1, 0.08, 0.42, 0, 0.92, -2.35);
  box(0.06, 0.6, 0.6, 0.5, 0.68, -2.35, 0.1);
  box(0.06, 0.6, 0.6, -0.5, 0.68, -2.35, 0.1);
  add(new THREE.SphereGeometry(0.17, 8, 6).translate(0, 0.88, 0.15), 0.9);
  for (const x of [-0.8, 0.8]) for (const [z, w] of [[1.75, 0.32], [-1.75, 0.42]]) add(new THREE.CylinderGeometry(0.36, 0.36, w, 14).rotateZ(Math.PI / 2).translate(x, 0.36, z), 0.03);
  // Shadows are drawn once, so a moving car brings its own.
  add(new THREE.PlaneGeometry(2.3, 5.6).rotateX(-Math.PI / 2).translate(0, 0.03, 0), 0.02);
  return mergeGeometries(parts)!;
}

function Cars({ stadium: s }: { stadium: Stadium }) {
  const mesh = useRef<THREE.InstancedMesh>(null!);
  const shape = useMemo(() => car(), []);
  const { line } = s.circuit!;
  const drive = useMemo(() => pace(line, lap(s)), [line, s]);
  const still = useMemo(() => reducedMotion(), []);
  // Strung out over two thirds of the lap, some in pairs.
  const at = useRef(Array.from({ length: 20 }, (_, i) => 4200 - i * 165 + (i % 3 === 1 ? 135 : 0)));
  const o = useMemo(() => new THREE.Object3D(), []);
  const put = () => {
    at.current.forEach((d, i) => {
      const p = drive.at(d);
      const side = ((i * 37) % 7) / 7 - 0.5;
      o.position.set(p.x - p.dz * side * 4, 0.06, p.z + p.dx * side * 4);
      o.rotation.y = Math.atan2(p.dx, p.dz);
      o.updateMatrix();
      mesh.current.setMatrixAt(i, o.matrix);
    });
    mesh.current.instanceMatrix.needsUpdate = true;
  };
  useLayoutEffect(() => {
    const c = new THREE.Color();
    for (let i = 0; i < 20; i++) mesh.current.setColorAt(i, c.set(TEAMS[Math.floor(i / 2)]));
    mesh.current.instanceColor!.needsUpdate = true;
    put();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the cars are made
  }, []);
  useFrame((_, dt) => {
    if (still) return;
    // The same speed for everyone at the same spot, so nobody drives through anybody.
    at.current = at.current.map((d) => d + drive.speed(d) * Math.min(dt, 0.1));
    put();
  });
  return (
    <instancedMesh ref={mesh} args={[shape, undefined, 20]} frustumCulled={false}>
      <meshStandardMaterial vertexColors roughness={0.35} metalness={0.15} />
    </instancedMesh>
  );
}
