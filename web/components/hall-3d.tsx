"use client";
/* eslint-disable react-hooks/immutability -- three.js cameras and lights are changed in place every frame */

import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { EYE_HEIGHT, type Hall, type Seat } from "@/lib/venue";
import { filmFragment, filmVertex } from "./film";

type Props = {
  hall: Hall;
  seats: Seat[];
  sold: Set<string>;
  picked: string[];
  seated: Seat | null;
  onSeat: (seat: Seat) => void;
};

const FREE = new THREE.Color("#d9dce1");
const TAKEN = new THREE.Color("#30343b");
const MINE = new THREE.Color("#0070f3");
const HOVER = new THREE.Color("#7ab8ff");
const FLIGHT_SECONDS = 1.5;

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const part = (w: number, h: number, d: number, x: number, y: number, z: number, tilt = 0) =>
  new RoundedBoxGeometry(w, h, d, 2, 0.05).rotateX(tilt).translate(x, y, z);

/** One seat, 1 unit wide; instances scale it to the real width. */
const seatGeometry = () =>
  mergeGeometries([
    part(0.8, 0.16, 0.5, 0, 0.42, 0),
    part(0.8, 0.66, 0.13, 0, 0.76, 0.29, 0.16),
    part(0.1, 0.1, 0.46, -0.45, 0.6, 0.02),
    part(0.1, 0.1, 0.46, 0.45, 0.6, 0.02),
    part(0.7, 0.34, 0.3, 0, 0.17, 0.08),
  ]);

const personGeometry = () =>
  mergeGeometries([
    new THREE.SphereGeometry(0.105, 12, 10).scale(1, 1.2, 1.05).translate(0, 1.17, 0.12),
    new THREE.CapsuleGeometry(0.17, 0.3, 4, 10).scale(1.1, 1, 0.7).translate(0, 0.76, 0.14),
  ]);

function Seats({ seats, sold, picked, seated, onSeat }: Omit<Props, "hall">) {
  const mesh = useRef<THREE.InstancedMesh>(null!);
  const people = useRef<THREE.InstancedMesh>(null!);
  const [hover, setHover] = useState<number | null>(null);
  const geometry = useMemo(() => seatGeometry(), []);
  const person = useMemo(() => personGeometry(), []);
  const camera = useThree((s) => s.camera);
  const element = useThree((s) => s.gl.domElement);
  const taken = useMemo(() => seats.filter((s) => sold.has(s.id)), [seats, sold]);

  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    seats.forEach((s, i) => mesh.current.setMatrixAt(i, m.makeScale(s.width, 1, 1).setPosition(s.x, s.y, s.z)));
    mesh.current.instanceMatrix.needsUpdate = true;
    mesh.current.computeBoundingSphere();
    taken.forEach((s, i) => people.current.setMatrixAt(i, m.identity().setPosition(s.x, s.y, s.z)));
    people.current.instanceMatrix.needsUpdate = true;
  }, [seats, taken]);

  useLayoutEffect(() => {
    seats.forEach((s, i) => {
      const mine = picked.includes(s.id) || seated?.id === s.id;
      mesh.current.setColorAt(i, mine ? MINE : i === hover ? HOVER : sold.has(s.id) ? TAKEN : FREE);
    });
    if (mesh.current.instanceColor) mesh.current.instanceColor.needsUpdate = true;
  }, [seats, sold, picked, seated, hover]);

  useEffect(() => {
    document.body.style.cursor = hover === null ? "" : "pointer";
    return () => void (document.body.style.cursor = "");
  }, [hover]);

  // Seats are only a few pixels wide on a phone, so a near miss picks the closest one.
  const nearest = (e: MouseEvent) => {
    if (seated || e.target !== element) return;
    const box = element.getBoundingClientRect();
    const v = new THREE.Vector3();
    let best: Seat | null = null;
    let gap = 22;
    for (const s of seats) {
      v.set(s.x, s.y + 0.6, s.z).project(camera);
      const d = Math.hypot(((v.x + 1) / 2) * box.width + box.left - e.clientX, ((1 - v.y) / 2) * box.height + box.top - e.clientY);
      if (d < gap) [best, gap] = [s, d];
    }
    if (best) onSeat(best);
  };

  return (
    <>
      <instancedMesh
        ref={mesh}
        onPointerMissed={nearest}
        args={[geometry, undefined, seats.length]}
        onPointerMove={(e: ThreeEvent<PointerEvent>) => {
          e.stopPropagation();
          if (e.pointerType === "mouse") setHover(e.instanceId ?? null);
        }}
        onPointerOut={() => setHover(null)}
        onClick={(e: ThreeEvent<MouseEvent>) => {
          e.stopPropagation();
          // A drag to look around also ends in a click.
          if (e.delta < 8 && e.instanceId !== undefined) onSeat(seats[e.instanceId]);
        }}
      >
        <meshStandardMaterial roughness={0.8} />
      </instancedMesh>
      <instancedMesh ref={people} args={[person, undefined, taken.length]} raycast={() => null} frustumCulled={false}>
        <meshStandardMaterial color="#4a4f59" roughness={0.9} />
      </instancedMesh>
    </>
  );
}

function Room({ hall, seats, dark }: { hall: Hall; seats: Seat[]; dark: boolean }) {
  const film = useRef<THREE.ShaderMaterial>(null!);
  const house = useRef<THREE.HemisphereLight>(null!);
  const key = useRef<THREE.DirectionalLight>(null!);
  // One material for every wall light, so they dim together.
  const slots = useMemo(() => new THREE.MeshBasicMaterial({ color: "#ffdfb0", transparent: true }), []);
  const uniforms = useMemo(() => ({ t: { value: 6 } }), []);

  const rows = useMemo(
    () =>
      hall.sections.flatMap((s) =>
        s.rows.map((row) => {
          const inRow = seats.filter((q) => q.row === row);
          const edges: number[] = [];
          let n = 0;
          for (const b of s.blocks) {
            const l = inRow[n];
            const r = inRow[n + b - 1];
            edges.push(l.x - l.width / 2 - 0.1, r.x + r.width / 2 + 0.1);
            n += b;
          }
          return { row, y: inRow[0].y, z: inRow[0].z, pitch: s.pitch, edges };
        }),
      ),
    [hall, seats],
  );
  const last = rows[rows.length - 1];
  const width = 2 * Math.max(...seats.map((s) => s.x + s.width / 2)) + 3.2;
  const depth = last.z + 2.6;
  const height = Math.max(hall.screen.bottom + hall.screen.height + 1, last.y + 3.6);
  const still = useMemo(() => reducedMotion(), []);

  useFrame((_, dt) => {
    const step = Math.min(dt, 0.05);
    if (!still) film.current.uniforms.t.value += step;
    const ease = 1 - Math.exp(-step * 2.4);
    house.current.intensity += ((dark ? 0.22 : 2.1) - house.current.intensity) * ease;
    key.current.intensity += ((dark ? 0 : 1.7) - key.current.intensity) * ease;
    slots.opacity += ((dark ? 0.12 : 1) - slots.opacity) * ease;
  });

  return (
    <>
      <hemisphereLight ref={house} args={["#fff4e6", "#3a3f4a", 2.1]} />
      <directionalLight ref={key} position={[6, 14, 4]} intensity={1.7} />
      {/* Light thrown back by the screen. */}
      <pointLight position={[0, hall.screen.bottom + hall.screen.height / 2, 2.2]} color="#ffc79a" intensity={95} decay={1.75} />

      {/* Inside faces only, so the near walls vanish when you look in from outside. */}
      <mesh position={[0, height / 2 - 0.02, depth / 2 - 0.4]}>
        <boxGeometry args={[width, height, depth]} />
        <meshStandardMaterial color="#23262d" side={THREE.BackSide} roughness={1} />
      </mesh>

      {rows.map((r) => (
        <mesh key={r.row} position={[0, r.y / 2 - 0.01, r.z + 0.45 - r.pitch / 2]}>
          <boxGeometry args={[width, r.y + 0.02, r.pitch]} />
          <meshStandardMaterial color="#3a3e47" roughness={1} />
        </mesh>
      ))}
      {rows.flatMap((r) =>
        r.edges.map((x, i) => (
          <mesh key={`${r.row}${i}`} position={[x, r.y + 0.03, r.z + 0.44 - r.pitch]}>
            <boxGeometry args={[0.16, 0.03, 0.03]} />
            <meshBasicMaterial color="#ffd9a0" />
          </mesh>
        )),
      )}

      {[-1, 1].flatMap((side) =>
        [0.2, 0.38, 0.56, 0.74, 0.92].map((k) => (
          <mesh key={`${side}${k}`} position={[side * (width / 2 - 0.03), height * 0.62, depth * k - 0.4]} rotation-y={(-side * Math.PI) / 2} material={slots}>
            {/* One-sided, so it disappears with its wall. */}
            <planeGeometry args={[0.1, height * 0.42]} />
          </mesh>
        )),
      )}

      <mesh position={[0, hall.screen.bottom + hall.screen.height / 2, 0]}>
        <planeGeometry args={[hall.screen.width, hall.screen.height]} />
        <shaderMaterial ref={film} vertexShader={filmVertex} fragmentShader={filmFragment} uniforms={uniforms} toneMapped={false} />
      </mesh>
      <mesh position={[0, hall.screen.bottom + hall.screen.height / 2, -0.06]}>
        <planeGeometry args={[hall.screen.width + 0.5, hall.screen.height + 0.5]} />
        <meshBasicMaterial color="#050506" />
      </mesh>
    </>
  );
}

/** Flies between the overview and a seat, then hands over to orbiting or looking around. */
function Rig({ hall, seats, seated }: { hall: Hall; seats: Seat[]; seated: Seat | null }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const element = useThree((s) => s.gl.domElement);
  const aspect = useThree((s) => s.size.width / s.size.height);
  const orbit = useRef<OrbitControls | null>(null);
  const look = useRef({ yaw: 0, pitch: 0 });
  const flight = useRef({ t: 1, from: new THREE.Vector3(), mid: new THREE.Vector3(), to: new THREE.Vector3(), lookFrom: new THREE.Vector3(), lookTo: new THREE.Vector3(), fovFrom: 40, fovTo: 40 });

  const home = useMemo(() => {
    const deep = seats[seats.length - 1].z;
    const back = Math.max(1.06, 1.4 / aspect);
    const target = new THREE.Vector3(-1.2, 1.6, deep * 0.5);
    return { target, position: new THREE.Vector3(deep * 0.5, deep * 0.95, deep * 1.3).multiplyScalar(back).add(target) };
  }, [seats, aspect]);
  const screen = useMemo(() => new THREE.Vector3(0, hall.screen.bottom + hall.screen.height / 2, 0), [hall]);

  useEffect(() => {
    const o = new OrbitControls(camera, element);
    o.enablePan = false;
    o.enableDamping = true;
    o.maxPolarAngle = 1.35;
    o.minDistance = 8;
    orbit.current = o;
    return () => o.dispose();
  }, [camera, element]);

  // Start a flight whenever the seat, or the shape of the window, changes.
  const started = useRef(false);
  useEffect(() => {
    const f = flight.current;
    const o = orbit.current!;
    f.from.copy(camera.position);
    camera.getWorldDirection(f.lookFrom).multiplyScalar(12).add(camera.position);
    if (seated) {
      f.to.set(seated.x, seated.y + EYE_HEIGHT, seated.z - 0.05);
      f.lookTo.copy(screen);
    } else {
      f.to.copy(home.position);
      f.lookTo.copy(home.target);
    }
    f.mid.lerpVectors(f.from, f.to, 0.5);
    f.mid.y = Math.max(f.from.y, f.to.y) + (seated ? 0.4 : 0);
    f.fovFrom = camera.fov;
    // Keep about 75 degrees across, whatever the window shape.
    f.fovTo = seated ? Math.min(88, (2 * Math.atan(Math.tan((75 * Math.PI) / 360) / aspect) * 180) / Math.PI) : 36;
    f.t = !started.current || reducedMotion() ? 0.9999 : 0;
    started.current = true;
    o.enabled = false;
    o.maxDistance = home.position.distanceTo(home.target) * 1.3;
    const d = f.lookTo.clone().sub(f.to);
    look.current = { yaw: Math.atan2(-d.x, -d.z), pitch: Math.atan2(d.y, Math.hypot(d.x, d.z)) };
  }, [seated, home, screen, camera, aspect]);

  useEffect(() => {
    if (!seated) return;
    let last: { id: number; x: number; y: number } | null = null;
    const turn = (dx: number, dy: number) => {
      const l = look.current;
      l.yaw += dx;
      l.pitch = THREE.MathUtils.clamp(l.pitch + dy, -1.1, 1.1);
    };
    const down = (e: PointerEvent) => (last = { id: e.pointerId, x: e.clientX, y: e.clientY });
    const move = (e: PointerEvent) => {
      if (last?.id !== e.pointerId) return;
      turn((e.clientX - last.x) * 0.0035, (e.clientY - last.y) * 0.0035);
      last = { id: e.pointerId, x: e.clientX, y: e.clientY };
    };
    const up = () => (last = null);
    const keyDown = (e: KeyboardEvent) => {
      const by = { ArrowLeft: [0.12, 0], ArrowRight: [-0.12, 0], ArrowUp: [0, 0.08], ArrowDown: [0, -0.08] }[e.key];
      if (!by) return;
      e.preventDefault();
      turn(by[0], by[1]);
    };
    const box = element.closest("[data-hall]") as HTMLElement;
    element.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    box.addEventListener("keydown", keyDown);
    return () => {
      element.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      box.removeEventListener("keydown", keyDown);
    };
  }, [seated, element]);

  const v = useMemo(() => new THREE.Vector3(), []);
  useFrame((_, dt) => {
    const f = flight.current;
    const o = orbit.current!;
    if (f.t < 1) {
      f.t = Math.min(1, f.t + dt / FLIGHT_SECONDS);
      const k = f.t < 0.5 ? 4 * f.t ** 3 : 1 - (-2 * f.t + 2) ** 3 / 2;
      camera.position.copy(f.from).multiplyScalar((1 - k) ** 2).addScaledVector(f.mid, 2 * k * (1 - k)).addScaledVector(f.to, k * k);
      camera.lookAt(v.lerpVectors(f.lookFrom, f.lookTo, k));
      camera.fov = THREE.MathUtils.lerp(f.fovFrom, f.fovTo, k);
      camera.updateProjectionMatrix();
      if (f.t === 1 && !seated) {
        o.target.copy(home.target);
        o.enabled = true;
      }
    } else if (seated) {
      const { yaw, pitch } = look.current;
      camera.rotation.set(pitch, yaw, 0, "YXZ");
    } else o.update();
  });
  return null;
}

export default function Hall3D({ hall, seats, sold, picked, seated, onSeat }: Props) {
  return (
    <Canvas dpr={[1, 1.75]} camera={{ fov: 36, near: 0.05, far: 160, position: [14, 18, 32] }} style={{ touchAction: "none" }}>
      <color attach="background" args={["#0b0c0f"]} />
      <Room hall={hall} seats={seats} dark={seated !== null} />
      <Seats seats={seats} sold={sold} picked={picked} seated={seated} onSeat={onSeat} />
      <Rig hall={hall} seats={seats} seated={seated} />
    </Canvas>
  );
}
