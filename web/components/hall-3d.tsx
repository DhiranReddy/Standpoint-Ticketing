"use client";
/* eslint-disable react-hooks/immutability -- three.js cameras and uniforms are changed in place every frame */

import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { Suspense, use, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { loadBake, type Bake } from "@/lib/bake";
import { hallFragment, hallVertex, seatFragment, seatVertex } from "@/lib/shaders";
import { asset } from "@/lib/asset";
import { EYE_HEIGHT, type Hall, type Seat } from "@/lib/venue";
import Rig, { reducedMotion, type Place } from "./rig";

type Props = {
  hall: Hall;
  /** Which film is on the screen. */
  media: string;
  /** Pictures from the film, shown one after another. */
  stills: string[];
  seats: Seat[];
  sold: Set<string>;
  picked: string[];
  seated: Seat | null;
  /** A part of the hall to look at closely before choosing a seat. */
  near: Seat | null;
  /** Pixels on the right covered by the ticket, so the hall can centre itself in what's left. */
  covered: number;
  onSeat: (seat: Seat) => void;
  onNear: (seat: Seat) => void;
};

/** Below this width in pixels a seat is too small to tap, so the first tap moves closer. */
const TAPPABLE = 26;

/** Light levels every material shares. */
const shared = { house: { value: 1 }, film: { value: new THREE.Color(0.5, 0.35, 0.3) } };

function exitSign() {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 76;
  const g = c.getContext("2d")!;
  g.fillRect(0, 0, 256, 76);
  g.fillStyle = "#fff";
  g.font = "700 62px sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText("EXIT", 128, 42);
  return new THREE.CanvasTexture(c);
}

function Room({ bake, hall, media, stills }: { bake: Bake } & Pick<Props, "hall" | "media" | "stills">) {
  const front = useRef<THREE.Group>(null!);
  const material = useMemo(() => {
    // The exit door sits two wall bays from the front; see the side walls in tools/hall.py.
    const bay = (bake.size.depth + 0.2) / Math.round((bake.size.depth + 0.2) / 1.18);
    return new THREE.ShaderMaterial({
      vertexShader: hallVertex,
      fragmentShader: hallFragment,
      uniforms: {
        ...shared,
        houseMap: { value: bake.hall.house }, filmMap: { value: bake.hall.film }, detail: { value: bake.detail },
        houseRange: { value: bake.hall.houseRange }, filmRange: { value: bake.hall.filmRange },
        signMap: { value: exitSign() }, signZ: { value: -0.2 + 2 * bay },
      },
    });
  }, [bake]);

  // The opening view looks in through the screen, so the screen end only exists from inside.
  useFrame(({ camera }) => void (front.current.visible = camera.position.z > 0.4));

  return (
    <>
      <mesh geometry={bake.hall.room} material={material} />
      <group ref={front}>
        <mesh geometry={bake.hall.front} material={material} />
        <Film hall={hall} media={media} stills={stills} />
      </group>
    </>
  );
}

/** Seconds each still stays up. */
const SHOT = 9;
/** Films with footage. The rest show stills that drift slowly. */
const FOOTAGE: Record<string, string> = { "salt-coast": asset("film.mp4") };

/** An upright poster shown whole on a wide screen, over a dim blur of itself. */
function mount(poster: HTMLImageElement, shape: number) {
  const [canvas, small] = [document.createElement("canvas"), document.createElement("canvas")];
  Object.assign(canvas, { width: 1920, height: Math.round(1920 / shape) });
  Object.assign(small, { width: 24, height: Math.round(24 / shape) });
  const { naturalWidth: w, naturalHeight: h } = poster;
  // Drawn tiny and scaled back up: the canvas blur filter is missing in older Safari.
  small.getContext("2d")!.drawImage(poster, 0, (h - w / shape) / 2, w, w / shape, 0, 0, small.width, small.height);
  const g = canvas.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.globalAlpha = 0.6;
  g.drawImage(small, 0, 0, canvas.width, canvas.height);
  g.globalAlpha = 1;
  const wide = (canvas.height * w) / h;
  g.drawImage(poster, (canvas.width - wide) / 2, 0, wide, canvas.height);
  return canvas;
}

function usePicture(media: string, stills: string[], shape: number) {
  const picture = useMemo(() => {
    const footage = FOOTAGE[media];
    if (!footage) {
      const shots = stills.map((src) => {
        const image = new Image();
        image.src = src;
        const map = new THREE.Texture<HTMLImageElement | HTMLCanvasElement>(image);
        map.colorSpace = THREE.SRGBColorSpace;
        const shot = { map, source: image as HTMLImageElement | HTMLCanvasElement, ready: () => map.version > 0 };
        image.onload = () => {
          if (image.naturalHeight > image.naturalWidth) shot.source = mount(image, shape);
          map.image = shot.source;
          map.needsUpdate = true;
        };
        return shot;
      });
      return { shots, video: null };
    }
    const video = document.createElement("video");
    Object.assign(video, { src: footage, loop: true, muted: true, playsInline: true, preload: "auto" });
    const map = new THREE.VideoTexture(video);
    map.colorSpace = THREE.SRGBColorSpace;
    return { shots: [{ map, source: video, ready: () => video.readyState >= 2 }], video };
  }, [media, stills, shape]);
  useEffect(() => {
    const { video } = picture;
    if (!video) return;
    if (reducedMotion()) video.currentTime = 2;
    else video.play().catch(() => {}); // Autoplay refused: the first frame stays up.
    return () => video.pause();
  }, [picture]);
  return picture;
}

function Film({ hall, media, stills }: Pick<Props, "hall" | "media" | "stills">) {
  const { width, height, bottom } = hall.screen;
  const picture = usePicture(media, stills, width / height);
  const material = useRef<THREE.MeshBasicMaterial>(null!);
  const still = useMemo(() => reducedMotion(), []);
  const geometry = useMemo(() => {
    const g = new THREE.PlaneGeometry(width, height, 24, 1);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, 0.35 * (p.getX(i) / (width / 2)) ** 2 - 0.12);
    return g;
  }, [width, height]);

  // The hall is lit by the average colour of the picture.
  const probe = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 8;
    c.height = 4;
    return { g: c.getContext("2d", { willReadFrequently: true })!, wait: 0, to: new THREE.Color(0.9, 0.6, 0.5), px: new THREE.Color() };
  }, []);
  useFrame(({ clock }, dt) => {
    // Cut to the next picture, unless it's still loading.
    const next = picture.shots[still ? 0 : Math.floor(clock.elapsedTime / SHOT) % picture.shots.length];
    const shot = next.ready() ? next : picture.shots[0];
    material.current.map = shot.map;
    if (shot.source instanceof HTMLImageElement && shot.ready()) {
      const t = still ? 0 : clock.elapsedTime * 0.05;
      const k = 0.9 - 0.04 * Math.sin(t);
      // Fill the screen and crop the rest, as a projector would.
      const shape = shot.source.naturalWidth / shot.source.naturalHeight / (width / height);
      const [kx, ky] = [k * Math.min(1, 1 / shape), k * Math.min(1, shape)];
      shot.map.repeat.set(kx, ky);
      shot.map.offset.set((1 - kx) * (0.5 + 0.45 * Math.sin(t * 1.3)), (1 - ky) * (0.5 + 0.3 * Math.cos(t)));
    }
    probe.wait -= dt;
    if (probe.wait < 0 && shot.ready()) {
      probe.wait = 0.3;
      probe.g.drawImage(shot.source, 0, 0, 8, 4);
      const d = probe.g.getImageData(0, 0, 8, 4).data;
      probe.to.setRGB(0, 0, 0);
      for (let i = 0; i < d.length; i += 4) probe.to.add(probe.px.setRGB(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255, THREE.SRGBColorSpace));
      probe.to.multiplyScalar(2.6 / (d.length / 4));
    }
    shared.film.value.lerp(probe.to, Math.min(1, dt * 3));
  });

  return (
    <mesh geometry={geometry} position={[0, bottom + height / 2, 0]}>
      <meshBasicMaterial ref={material} map={picture.shots[0].map} toneMapped={false} />
    </mesh>
  );
}

function SeatGroup({ light, seats, sold, picked, seated, screenAt, detail, onTap }: {
  light: Bake["seats"][number]; seats: Seat[]; sold: Set<string>; picked: string[]; seated: Seat | null;
  screenAt: THREE.Vector3; detail: THREE.Texture; onTap: (s: Seat, touch: boolean) => void;
}) {
  const mesh = useRef<THREE.InstancedMesh>(null!);
  const hover = useRef(-1);
  const geometry = useMemo(() => {
    const g = light.geometry.clone();
    g.setAttribute("state", new THREE.InstancedBufferAttribute(new Float32Array(seats.length * 3), 3).setUsage(THREE.DynamicDrawUsage));
    return g;
  }, [light, seats]);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: seatVertex,
        fragmentShader: seatFragment,
        uniforms: {
          ...shared, houseMap: { value: light.house }, filmMap: { value: light.film }, detail: { value: detail },
          houseRange: { value: light.houseRange }, filmRange: { value: light.filmRange }, screenAt: { value: screenAt },
        },
      }),
    [light, detail, screenAt],
  );
  const fresh = useRef(true);

  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    seats.forEach((s, i) => mesh.current.setMatrixAt(i, m.makeTranslation(s.x, s.y, s.z)));
    mesh.current.instanceMatrix.needsUpdate = true;
    mesh.current.computeBoundingSphere();
  }, [seats]);

  useFrame((_, dt) => {
    const a = geometry.attributes.state as THREE.InstancedBufferAttribute;
    const k = fresh.current ? 1 : 1 - Math.exp(-dt * 9);
    fresh.current = false;
    let moved = false;
    seats.forEach((s, i) => {
      const want = [sold.has(s.id) && seated?.id !== s.id ? 1 : 0, picked.includes(s.id) ? 1 : 0, hover.current === i ? 1 : 0];
      want.forEach((w, j) => {
        const now = a.array[i * 3 + j];
        if (Math.abs(w - now) < 0.002) return;
        a.array[i * 3 + j] = now + (w - now) * k;
        moved = true;
      });
    });
    if (moved) a.needsUpdate = true;
  });

  const point = (i: number) => {
    hover.current = i;
    document.body.style.cursor = i < 0 ? "" : "pointer";
  };
  useEffect(() => () => void (document.body.style.cursor = ""), []);

  return (
    <instancedMesh
      ref={mesh}
      args={[geometry, material, seats.length]}
      onPointerMove={(e: ThreeEvent<PointerEvent>) => {
        e.stopPropagation();
        if (e.pointerType === "mouse") point(e.instanceId ?? -1);
      }}
      onPointerOut={() => point(-1)}
      onClick={(e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation();
        // A drag also ends in a click.
        if (e.delta < 8 && e.instanceId !== undefined) onTap(seats[e.instanceId], (e.nativeEvent as PointerEvent).pointerType === "touch");
      }}
    />
  );
}

function Seats({ bake, hall, seats, sold, picked, seated, near, onSeat, onNear }: Omit<Props, "covered" | "media" | "stills"> & { bake: Bake }) {
  const camera = useThree((s) => s.camera);
  const element = useThree((s) => s.gl.domElement);
  const groups = useMemo(() => bake.seats.map((b) => seats.filter((s) => b.sections.includes(s.section))), [bake, seats]);
  const screenAt = useMemo(() => new THREE.Vector3(0, hall.screen.bottom + hall.screen.height / 2, 0), [hall]);

  const onScreen = (s: Seat, dx = 0) => {
    const box = element.getBoundingClientRect();
    const v = new THREE.Vector3(s.x + dx, s.y + 0.7, s.z).project(camera);
    return { x: ((v.x + 1) / 2) * box.width + box.left, y: ((1 - v.y) / 2) * box.height + box.top };
  };
  const tap = (s: Seat, touch: boolean) => {
    const size = Math.abs(onScreen(s, s.width).x - onScreen(s).x);
    if (touch && !near && !seated && size < TAPPABLE) onNear(s);
    else onSeat(s);
  };
  // Fingers miss, so a tap between seats takes the closest one.
  const missed = (e: MouseEvent) => {
    if (seated || e.target !== element) return;
    let best: Seat | null = null;
    let gap = 26;
    for (const s of seats) {
      const p = onScreen(s);
      const d = Math.hypot(p.x - e.clientX, p.y - e.clientY);
      if (d < gap) [best, gap] = [s, d];
    }
    if (best) tap(best, (e as PointerEvent).pointerType === "touch");
  };

  return (
    <group onPointerMissed={missed}>
      {bake.seats.map((b, i) => (
        <SeatGroup key={i} light={b} seats={groups[i]} sold={sold} picked={picked} seated={seated} screenAt={screenAt} detail={bake.detail} onTap={tap} />
      ))}
    </group>
  );
}

/** Three places to be: outside looking in, close to a block, or in a seat. */
function usePlace({ hall, seats, seated, near }: Pick<Props, "hall" | "seats" | "seated" | "near">): Place {
  return useMemo(() => {
    const room = seats[seats.length - 1];
    const wide = Math.max(...seats.map((s) => s.x));
    // The opening view was framed for a hall 7.3 m to its end seats. Others step back or in to match.
    const k = wide / 7.3;
    return {
      key: seated?.id ?? (near ? `near ${near.id}` : ""),
      limit: seated ? [2.9, 1.1] : near ? [wide, room.z] : [0.42, 0.24],
      rate: seated ? 0.0035 : near ? 0.012 : 0.0016,
      closest: seated ? 0.55 : 0.4,
      goal: (s, pos, aim, tall) => {
        if (seated) {
          pos.set(seated.x, seated.y + EYE_HEIGHT, seated.z - 0.06);
          const mid = hall.screen.bottom + hall.screen.height / 2 - pos.y;
          const turned = Math.atan2(pos.x, pos.z) + s.x;
          const tipped = Math.atan2(mid, Math.hypot(pos.x, pos.z)) - 0.03 + s.y;
          aim.set(-Math.sin(turned) * Math.cos(tipped), Math.sin(tipped), -Math.cos(turned) * Math.cos(tipped)).multiplyScalar(10).add(pos);
          return 74;
        } else if (near) {
          const x = THREE.MathUtils.clamp(near.x - s.x, -wide, wide);
          const z = THREE.MathUtils.clamp(near.z + s.y, hall.firstRowZ, room.z);
          const y = ((z - hall.firstRowZ) / (room.z - hall.firstRowZ)) * room.y;
          aim.set(x, y + 0.6, z);
          pos.set(x * 0.9, y + 3.5, z - 5.2);
          return 44;
        } else {
                // A tall window sees more floor, so step in and down to keep its front edge out of shot.
          aim.set(0, (tall ? 3.6 : 3.1) * k, room.z * 0.55);
          const r = room.z * 0.55 + (tall ? 3.3 : 5.8) * k;
          pos.set(-Math.sin(s.x) * r, ((tall ? 4.7 : 6.3) - s.y * 11) * k, aim.z - Math.cos(s.x) * r);
          return tall ? 68 : 58;
        }
      },
      // Rise over the rows on the way, but stay under the ceiling.
      arc: (pos, bump, distance) => void (pos.y += bump * Math.min(1.1, distance * 0.12)),
      after: (step) => void (shared.house.value += ((seated ? 0.012 : 1) - shared.house.value) * (1 - Math.exp(-step * 2.2))),
    };
  }, [hall, seats, seated, near]);
}

/** Draws a hall 30 times a second, plenty for a film. Moving the camera asks for more. */
function Projector() {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    const timer = setInterval(() => invalidate(), 1000 / 30);
    return () => clearInterval(timer);
  }, [invalidate]);
  return null;
}

function Scene(props: Props) {
  const bake = use(loadBake(props.hall.id));
  return (
    <>
      <Room bake={bake} hall={props.hall} media={props.media} stills={props.stills} />
      <Seats {...props} bake={bake} />
    </>
  );
}

export default function Hall3D(props: Props) {
  const [ready, setReady] = useState(false);
  const place = usePlace(props);
  useEffect(() => {
    loadBake(props.hall.id).then(() => setReady(true));
  }, [props.hall.id]);
  return (
    <>
      <Canvas frameloop="demand" dpr={[1, 2]} gl={{ antialias: true, powerPreference: "high-performance" }} camera={{ near: 0.08, far: 60 }} style={{ touchAction: "none" }} onCreated={({ gl }) => (gl.toneMappingExposure = 1.25)}>
        <color attach="background" args={["#000"]} />
        <Projector />
        <Rig place={place} covered={props.covered} />
        <Suspense fallback={null}>
          <Scene {...props} />
        </Suspense>
      </Canvas>
      {!ready && <p className="pointer-events-none absolute inset-0 grid place-items-center text-neutral-300">Opening the hall…</p>}
    </>
  );
}
