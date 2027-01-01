"use client";
/* eslint-disable react-hooks/immutability -- three.js objects are changed in place */

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { blocksIn, flat, frame, nearest, opening, place as put, RAD, reach, roofAt, signs, sunAt, within, type Stadium, type StadiumSeat, type Stand } from "@/lib/stadium";
import { EYE_HEIGHT } from "@/lib/venue";
import Rig, { type Place } from "./rig";
import { depth, Ground, shade, spot, Surroundings } from "./stadium-ground";
import { canvas, sky } from "./stadium-textures";
import { SEAT_COLOURS } from "@/venues/stadiums";

type Props = {
  stadium: Stadium;
  start: Date;
  seats: StadiumSeat[];
  sold: Set<string>;
  picked: string[];
  seated: StadiumSeat | null;
  /** A seat in the stand or block to look at before choosing a seat. */
  near: StadiumSeat | null;
  /** Looking at all of that stand, not one block of it. */
  whole: boolean;
  covered: number;
  onSeat: (s: StadiumSeat) => void;
  onNear: (s: StadiumSeat) => void;
};

const COLOURS: Record<string, string> = { ...SEAT_COLOURS, taken: "#2c2e31", mine: "#fffaf0" };
/** Blocks closer than this get seats with legs and thickness. */
const DETAIL = 48;
/** And closer than this, seats with round corners too. */
const ROUND = 20;
const BRIGHT = 0.95;

type Block = { stand: Stand; number: number; from: number; to: number; seats: StadiumSeat[]; /** Brightness of each seat, from how much sky it sees. */ light: Float32Array };

/** A moulded seat: one curved shell for pan and back, darker where they meet, on a steel bracket. */
function shell(across: number, close: boolean) {
  const side: [number, number, number][] = close
    ? [[-0.24, 0.4, 1], [-0.22, 0.435, 1], [-0.1, 0.425, 0.95], [0.05, 0.41, 0.75], [0.15, 0.42, 0.6], [0.2, 0.47, 0.65], [0.23, 0.58, 0.85], [0.26, 0.7, 1], [0.28, 0.8, 1], [0.285, 0.84, 1]]
    : [[-0.24, 0.43, 1], [0.17, 0.41, 0.65], [0.28, 0.84, 1]];
  const [at, tone, index]: number[][] = [[], [], []];
  side.forEach(([z, y, c], j) => {
    const top = j / (side.length - 1);
    for (let i = 0; i <= across; i++) {
      const u = (i / across) * 2 - 1;
      // Sides curl up on the pan and forward on the back, and the top corners are round.
      const curl = u ** 4 * 0.035;
      const slim = close && j === side.length - 1 ? 0.86 : 1;
      at.push(u * 0.222 * slim, y + (top < 0.5 ? curl : 0), z - (top >= 0.5 ? curl : 0));
      tone.push(c, c, c);
      if (i && j) {
        const q = j * (across + 1) + i;
        index.push(q, q - 1, q - across - 1, q - 1, q - across - 2, q - across - 1);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(tone, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  if (!close) return g;
  const bar = (w: number, h: number, d: number, x: number, y: number, z: number) => {
    const b = new THREE.BoxGeometry(w, h, d).translate(x, y, z);
    b.deleteAttribute("uv");
    b.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(b.attributes.position.count * 3).fill(0.22), 3));
    return b;
  };
  return mergeGeometries([g, bar(0.04, 0.4, 0.05, 0, 0.2, 0.12), bar(0.5, 0.04, 0.04, 0, 0.385, 0.02), bar(0.04, 0.04, 0.26, 0, 0.385, 0)])!;
}

function BlockSeats({ block, sold, picked, seated, shapes }: { block: Block; sold: Set<string>; picked: string[]; seated: StadiumSeat | null; shapes: Record<"far" | "middle" | "close", THREE.BufferGeometry> }) {
  const mesh = useRef<THREE.InstancedMesh>(null!);
  const invalidate = useThree((t) => t.invalidate);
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
      // Years of sun and dust: no two seats are quite the same.
      if (!mine) c.multiplyScalar(block.light[i] * (0.9 + (((i * 7919) % 97) / 97) * 0.16));
      mesh.current.setColorAt(i, c);
    });
    mesh.current.instanceMatrix.needsUpdate = true;
    mesh.current.instanceColor!.needsUpdate = true;
    mesh.current.computeBoundingSphere();
    invalidate();
  }, [block, sold, picked, seated, invalidate]);
  useFrame(({ camera }) => {
    const away = camera.position.distanceTo(centre);
    mesh.current.geometry = away < ROUND ? shapes.close : away < DETAIL ? shapes.middle : shapes.far;
  });
  return (
    <instancedMesh ref={mesh} args={[shapes.far, undefined, block.seats.length]} userData={{ block }} receiveShadow>
      <meshStandardMaterial vertexColors roughness={0.42} side={THREE.DoubleSide} />
    </instancedMesh>
  );
}

/** Stand names floating where the stands are. */
function Names({ stadium: s }: { stadium: Stadium }) {
  // Bigger where the ground is drawn small, as on a phone.
  const big = useThree((t) => THREE.MathUtils.clamp(700 / t.size.width, 1, 1.8));
  const far = s.circuit ? 5 : 1;
  const names = useMemo(() => (s.circuit ? signs(s).map(({ stands }) => ({ t: stands[stands.length >> 1], top: true })) : s.stands.map((t) => ({ t, top: !s.stands.some((o) => o.banks[0].y > t.banks[0].y + 1 && within((t.from + t.to) / 2, o.from, o.to)) })).filter(({ t, top }) => top || (depth(t.banks[0]) >= 5 && t.to - t.from > 14 && !s.stands.some((o) => o.banks[0].y > t.banks[0].y + 1 && o.banks[0].r - t.banks[0].r < 8 && within((t.from + t.to) / 2, o.from, o.to))))).map(({ t, top }) => {
    const map = canvas(512, 96, (g) => {
      g.font = `600 58px ${getComputedStyle(document.body).fontFamily}`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.lineWidth = 12;
      g.lineJoin = "round";
      g.strokeStyle = "rgb(0 0 0 / 0.75)";
      const full = signs(s).find((g) => g.stands.includes(t))!.word;
      // Short enough to show whole in the gap under a roof.
      const word = top || full.length < 5 ? full : t.code;
      g.strokeText(word, 256, 52, 490);
      g.fillStyle = "#fff6df";
      g.fillText(word, 256, 52, 490);
    });
    const [b, last] = [t.banks[0], t.banks[t.banks.length - 1]];
    const middle = (t.from + t.to) / 2;
    // The top tier's name sits on its roof. Lower ones sit over their seats, and hide when a roof is in the way.
    const r = (b.r + last.r + depth(last) * last.pitch) / 2;
    return { key: t.code, map, top, at: spot(s, middle, top ? r : b.r + 3, top ? (roofAt(s, middle, r) ?? b.y) + (s.circuit ? 22 : 3) : b.y + 4) };
  }), [s]);
  return names.map((n) => (
    <sprite key={n.key} position={n.at} scale={[34 * big * far, 6.4 * big * far, 1]} renderOrder={5}>
      <spriteMaterial map={n.map} depthTest={!n.top} transparent toneMapped={false} />
    </sprite>
  ));
}

/** Daylight from the sun and the painted sky, or the four towers at night. */
function Light({ stadium: s, start, night }: { stadium: Stadium; start: Date; night: boolean }) {
  const sun = useMemo(() => sunAt(start, s.place.lat, s.place.lon), [start, s]);
  const { gl, scene, invalidate } = useThree();
  const light = useRef<THREE.DirectionalLight>(null!);
  // Grounds without towers have their lamps along the edge of the roof.
  const lamps = useMemo(() => (s.masts.length ? s.masts : [45, 135, 225, 315].map((b): [number, number, number] => {
    const { x, z } = put(s, b, s.roofs[0].line[0][0]);
    return [x, z, s.roofs[0].line[0][1]];
  })), [s]);
  const wide = reach(s) + 22;
  const away = Math.max(420, wide * 1.4);
  const deep = s.circuit ? wide : 300;
  useEffect(() => {
    const picture = sky(night, sun.from, Math.max(sun.height, 4));
    const maker = new THREE.PMREMGenerator(gl);
    const made = maker.fromEquirectangular(picture);
    scene.background = picture;
    scene.environment = made.texture;
    scene.environmentIntensity = 0.9;
    // Nothing moves, so the shadows are drawn once.
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
    invalidate();
    return () => {
      scene.background = scene.environment = null;
      made.dispose();
      picture.dispose();
      maker.dispose();
    };
  }, [gl, scene, sun, night, invalidate]);
  const d = put({}, night ? 40 : sun.from, Math.cos(sun.height * RAD) * away);
  const warm = Math.max(0, Math.min(1, 1 - sun.height / 30));
  return (
    <>
      {night && <hemisphereLight args={["#c4cfe6", "#7a8468", 0.7]} />}
      {night && lamps.map(([x, z, h]) => <directionalLight key={`${x} ${z}`} position={[x, h * 1.25, z]} intensity={3 / lamps.length} color="#eef3ff" />)}
      {!night && (
        <directionalLight ref={light} castShadow position={[d.x, Math.sin(sun.height * RAD) * away, d.z]} intensity={3.3} color={new THREE.Color("#fff4e0").lerp(new THREE.Color("#ffc98a"), warm)}
          shadow-mapSize={[4096, 4096]} shadow-camera-left={-wide} shadow-camera-right={wide} shadow-camera-top={wide} shadow-camera-bottom={-wide} shadow-camera-near={away - deep} shadow-camera-far={away + deep} shadow-bias={-0.0004} shadow-normalBias={0.18} />
      )}
    </>
  );
}

/** Taps: a stand from far away, then a block, then a seat. */
function Taps({ stadium: s, seated, near, whole, onSeat, onNear }: Pick<Props, "stadium" | "seated" | "near" | "whole" | "onSeat" | "onNear">) {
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
      const { bearing, r } = flat(s, hit.point.x, hit.point.z);
      // Along a track the stands are slivers from far away, so near one is enough.
      const anywhere = !!s.circuit && !near && !seated;
      if (!anywhere && (r < s.field.radius + 1 || r > s.wall.radius + 4)) return;
      const meshes: THREE.InstancedMesh[] = [];
      scene.traverse((o) => void (o.userData.block && meshes.push(o as THREE.InstancedMesh)));
      // The block under the tap: the nearest seat to where it landed, so roofs and steps count too.
      let best: StadiumSeat | null = null;
      let gap = Infinity;
      for (const m of meshes) {
        const b = m.userData.block as Block;
        if (!anywhere && !within(bearing, b.from - 1, b.to + 1)) continue;
        for (const seat of b.seats) {
          const d = Math.hypot(seat.x - hit.point.x, (seat.y + 0.5 - hit.point.y) * 1.5, seat.z - hit.point.z);
          if (d < gap) [best, gap] = [seat, d];
        }
      }
      if (!best || (anywhere && gap > 90)) return;
      if (seated ? hit.distance < 45 : near && !whole && best.stand === near.stand && best.block === near.block) onSeat(best);
      else onNear(best);
    };
    element.addEventListener("pointerdown", press);
    element.addEventListener("pointerup", lift);
    return () => {
      element.removeEventListener("pointerdown", press);
      element.removeEventListener("pointerup", lift);
    };
  }, [camera, scene, gl, s, seated, near, whole, onSeat, onNear]);
  return null;
}

/** Opens up under a roof, as eyes do, so covered rows aren't gloomy close up. */
function Eyes({ light }: { light: number }) {
  useFrame(({ gl, invalidate }, dt) => {
    const goal = BRIGHT * Math.min(1.9, 1 / light);
    // The first frame after a rest comes with the whole rest as its time.
    gl.toneMappingExposure += (goal - gl.toneMappingExposure) * (1 - Math.exp(-Math.min(dt, 0.05) * 3));
    if (Math.abs(goal - gl.toneMappingExposure) > 0.002) invalidate();
  });
  return null;
}

/** From high above a track the ground's layers are too close to tell apart, unless the picture starts further off. */
function Lens({ near }: { near: number }) {
  const camera = useThree((t) => t.camera);
  useEffect(() => void (camera.near = near), [camera, near]);
  return null;
}

/** Has the graphics card get every material ready at once, before the first picture. Left to the first picture it does them one by one, which takes seconds on a first visit. */
function Warm({ onReady }: { onReady: () => void }) {
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    let gone = false;
    // The streets can arrive meanwhile and replace a material, and three.js would wait for the old one for ever.
    const enough = new Promise((done) => setTimeout(done, 3000));
    Promise.race([gl.compileAsync(scene, camera), enough]).catch(() => {}).then(() => gone || onReady());
    return () => void (gone = true);
  }, [gl, scene, camera, onReady]);
  return null;
}

/** Draws fewer dots when the picture falls behind, on a phone or a busy computer. It never goes back up, so it can't flicker between the two. */
function Pace() {
  const setDpr = useThree((t) => t.setDpr);
  const slow = useRef({ time: 0, frames: 0 });
  useFrame(({ gl }, dt) => {
    // A long gap is a hidden tab or the page still loading, not a slow picture.
    if (dt > 0.2) return void (slow.current = { time: 0, frames: 0 });
    const s = slow.current;
    s.time += dt;
    if (++s.frames < 45) return;
    if (s.time / s.frames > 1 / 45 && gl.getPixelRatio() > 1) setDpr(Math.max(1, gl.getPixelRatio() - 0.25));
    slow.current = { time: 0, frames: 0 };
  });
  return null;
}

function usePlace({ stadium: s, seated, near, whole }: Pick<Props, "stadium" | "seated" | "near" | "whole">): Place {
  return useMemo(() => {
    const stand = near && s.stands.find((t) => t.code === near.stand)!;
    let fit: ReturnType<typeof frame> | undefined;
    let fitted = 0;
    const size = reach(s);
    const ahead = seated && s.circuit ? Math.max(30, nearest(s, seated.x, seated.z).away) : 0;
    return {
      key: seated?.id ?? (near ? `near ${near.stand} ${whole ? "" : near.block}` : ""),
      limit: seated ? [2.9, 1.1] : near ? [0.5, 0.3] : [Math.PI * 2, 0.6],
      rate: near && !seated ? 0.002 : 0.004,
      closest: seated ? 0.3 : 0.35,
      goal: (drag, pos, aim, tall, wide) => {
        if (seated) {
          pos.set(seated.x, seated.y + EYE_HEIGHT, seated.z);
          // Towards the middle of the field, or straight out over the track.
          const turned = (ahead ? Math.PI - seated.bearing * RAD : Math.atan2(pos.x, pos.z)) + drag.x;
          const tipped = Math.atan2(-pos.y + 1, ahead || Math.hypot(pos.x, pos.z)) + 0.05 + drag.y;
          aim.set(-Math.sin(turned) * Math.cos(tipped), Math.sin(tipped), -Math.cos(turned) * Math.cos(tipped)).multiplyScalar(10).add(pos);
          return tall ? 62 : 74;
        }
        if (stand) {
          // Worked out again only when the window changes shape.
          if (!fit || fitted !== wide) [fit, fitted] = [frame(s, stand, wide, whole ? undefined : near.block), wide];
          const { eye, aim: to, across } = fit;
          pos.set(eye.x, eye.y, eye.z);
          const [dx, dy, dz] = [to.x - eye.x, to.y - eye.y, to.z - eye.z];
          const turned = Math.atan2(-dx, -dz) + drag.x;
          const tipped = Math.atan2(dy, Math.hypot(dx, dz)) + drag.y;
          aim.set(-Math.sin(turned) * Math.cos(tipped), Math.sin(tipped), -Math.cos(turned) * Math.cos(tipped)).multiplyScalar(10).add(pos);
          return across;
        }
        // The track is long from north to south, so it lies across a wide window and up a tall one.
        const round = (s.circuit ? (tall ? 170 : 112) : 205) * RAD - drag.x;
        const high = (s.circuit ? 0.86 : 0.8) - drag.y * 0.9;
        const far = size * (s.circuit ? (tall ? 2.2 : 2.05) : tall ? 3.1 : 2.75);
        pos.set(Math.sin(round) * Math.cos(high) * far, Math.max(12, Math.sin(high) * far), -Math.cos(round) * Math.cos(high) * far);
        aim.set(0, 0, 0);
        return tall ? 50 : 56;
      },
      // Fly in over the field, not through a roof.
      arc: (pos, bump, distance) => {
        if (s.circuit) return void (pos.y += bump * distance * 0.12);
        if (distance < 60) return void (pos.y += bump * Math.min(0.6, distance * 0.05));
        pos.x *= 1 - bump * 0.5;
        pos.z *= 1 - bump * 0.5;
        pos.y += bump * distance * 0.16;
      },
    };
  }, [s, seated, near, whole]);
}

export default function Stadium3D(props: Props) {
  const { stadium: s, seats, start, seated, near } = props;
  const place = usePlace(props);
  const [ready, setReady] = useState(false);
  const onReady = useCallback(() => setReady(true), []);
  const night = useMemo(() => sunAt(start, s.place.lat, s.place.lon).height < 0, [start, s]);
  const blocks = useMemo(() => {
    const by = Map.groupBy(seats, (x) => `${x.stand} ${x.block}`);
    return s.stands.flatMap((stand) => {
      const n = blocksIn(s, stand);
      const wide = (stand.to - stand.from) / n;
      // One reading per row, in the middle of the stand.
      const rows = new Map<string, number>();
      return Array.from({ length: n }, (_, i): Block => {
        const inside = by.get(`${stand.code} ${i + 1}`)!;
        const light = Float32Array.from(inside, (x) => {
          if (!rows.has(x.row)) rows.set(x.row, shade(opening(s, { ...put(s, (stand.from + stand.to) / 2, flat(s, x.x, x.z).r), y: x.y })));
          return rows.get(x.row)!;
        });
        return { stand, number: i + 1, from: stand.from + wide * i, to: stand.from + wide * (i + 1), seats: inside, light };
      });
    });
  }, [s, seats]);
  const looking = !seated && near ? blocks.find((b) => b.stand.code === near.stand && b.number === near.block) : null;
  const shapes = useMemo(() => ({ far: shell(1, false), middle: shell(2, true), close: shell(6, true) }), []);
  return (
    // Cars lap a circuit all the time. At any other ground nothing moves unless you do, so a still picture costs nothing.
    <Canvas frameloop={!ready ? "never" : s.circuit ? "always" : "demand"} shadows dpr={[1, 1.75]} gl={{ antialias: true, powerPreference: "high-performance" }} camera={{ near: 0.25, far: 5200 }} style={{ touchAction: "none" }} onCreated={({ gl }) => Object.assign(gl, { toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: BRIGHT })}>
      <fogExp2 attach="fog" args={[night ? "#22242e" : "#c3ced2", s.circuit ? 0.0003 : 0.00062]} />
      <Rig place={place} covered={props.covered} />
      <Light stadium={s} start={start} night={night} />
      <Ground stadium={s} night={night} />
      <Surroundings stadium={s} night={night} />
      {blocks.map((b) => <BlockSeats key={`${b.stand.code} ${b.number}`} block={b} sold={props.sold} picked={props.picked} seated={seated} shapes={shapes} />)}
      {!seated && !near && <Names stadium={s} />}
      <Lens near={seated ? 0.25 : s.circuit ? (near ? 1 : 8) : 0.25} />
      <Eyes light={looking ? looking.light[looking.seats.indexOf(near!)] ** 1.5 : 1} />
      <Pace />
      <Taps {...props} />
      <Warm onReady={onReady} />
    </Canvas>
  );
}
