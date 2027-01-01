"use client";
/* eslint-disable react-hooks/immutability -- three.js cameras are changed in place every frame */

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";

const FLIGHT_SECONDS = 1.7;
export const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Somewhere the camera can be, and how it moves there. */
export type Place = {
  /** A new key means a new place, so the camera flies to it. */
  key: string;
  /** How far a drag goes, sideways and up. */
  limit: [number, number];
  rate: number;
  /** The most it zooms in, as a share of the normal angle. */
  closest: number;
  /** Sets where to stand and what to look at. Returns the angle across the window, in degrees. `wide` is the window's width over its height. */
  goal: (drag: { x: number; y: number }, pos: THREE.Vector3, aim: THREE.Vector3, tall: boolean, wide: number) => number;
  /** Bends the flight. `bump` goes from 0 to 1 and back. */
  arc: (pos: THREE.Vector3, bump: number, distance: number) => void;
  after?: (step: number) => void;
};

/** Drag, pinch, wheel and arrow keys, and the flights between places. */
export default function Rig({ place, covered }: { place: Place; covered: number }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const element = useThree((s) => s.gl.domElement);
  const size = useThree((s) => s.size);
  // A ground is only drawn when asked, so everything that moves the camera asks.
  const invalidate = useThree((s) => s.invalidate);
  const at = useRef(place);
  useEffect(() => {
    at.current = place;
    invalidate();
  }, [place, covered, invalidate]);

  const drag = useRef({ x: 0, y: 0 });
  const zoom = useRef(1);
  const flight = useRef({ t: 1, pos: new THREE.Vector3(), yaw: 0, pitch: 0, across: 60 });
  const now = useRef({ pos: new THREE.Vector3(), yaw: 0, pitch: 0, across: 60 });
  const started = useRef(false);

  useEffect(() => {
    // Fly from wherever the camera is now.
    const { pos, yaw, pitch, across } = now.current;
    flight.current.pos.copy(pos);
    Object.assign(flight.current, { yaw, pitch, across, t: started.current && !reducedMotion() ? 0 : 1 });
    started.current = true;
    drag.current = { x: 0, y: 0 };
    zoom.current = 1;
  }, [place.key]);

  useEffect(() => {
    const free = size.width - covered;
    camera.setViewOffset(size.width, size.height, covered / 2, 0, size.width, size.height);
    camera.userData.free = free;
    return () => camera.clearViewOffset();
  }, [camera, size, covered]);

  useEffect(() => {
    const touches = new Map<number, { x: number; y: number }>();
    const spread = () => {
      const [a, b] = [...touches.values()];
      return Math.hypot(a.x - b.x, a.y - b.y);
    };
    const by = (dx: number, dy: number) => {
      const d = drag.current;
      const { limit, rate } = at.current;
      d.x = THREE.MathUtils.clamp(d.x + dx * rate, -limit[0], limit[0]);
      d.y = THREE.MathUtils.clamp(d.y + dy * rate, -limit[1], limit[1]);
      invalidate();
    };
    const scale = (k: number) => {
      zoom.current = THREE.MathUtils.clamp(zoom.current * k, at.current.closest, 1);
      invalidate();
    };
    const down = (e: PointerEvent) => touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const move = (e: PointerEvent) => {
      const p = touches.get(e.pointerId);
      if (!p) return;
      const before = touches.size === 2 ? spread() : 0;
      const [dx, dy] = [e.clientX - p.x, e.clientY - p.y];
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (before) scale(before / Math.max(1, spread()));
      else by(dx, dy);
    };
    const up = (e: PointerEvent) => void touches.delete(e.pointerId);
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      scale(Math.exp(e.deltaY * 0.0012));
    };
    const key = (e: KeyboardEvent) => {
      const step = { ArrowLeft: [34, 0], ArrowRight: [-34, 0], ArrowUp: [0, 24], ArrowDown: [0, -24] }[e.key];
      if (step) by(step[0], step[1]);
      else if (e.key === "+" || e.key === "=") scale(0.88);
      else if (e.key === "-") scale(1.14);
      else return;
      e.preventDefault();
    };
    const box = element.closest("[data-hall]") as HTMLElement;
    element.addEventListener("pointerdown", down);
    element.addEventListener("wheel", wheel, { passive: false });
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    box.addEventListener("keydown", key);
    return () => {
      element.removeEventListener("pointerdown", down);
      element.removeEventListener("wheel", wheel);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      box.removeEventListener("keydown", key);
    };
  }, [element, invalidate]);

  const goal = useMemo(() => ({ pos: new THREE.Vector3(), aim: new THREE.Vector3(), across: 60 }), []);
  const ease = useRef({ x: 0, y: 0, zoom: 1 });
  useFrame((_, dt) => {
    const step = Math.min(dt, 0.05);
    const s = ease.current;
    const k = 1 - Math.exp(-step * 14);
    s.x += (drag.current.x - s.x) * k;
    s.y += (drag.current.y - s.y) * k;
    s.zoom += (zoom.current - s.zoom) * k;

    goal.across = place.goal(s, goal.pos, goal.aim, size.height > size.width - covered, (size.width - covered) / size.height);
    goal.across *= s.zoom;

    const f = flight.current;
    const n = now.current;
    const d = goal.aim.sub(goal.pos);
    const yaw = Math.atan2(-d.x, -d.z);
    const pitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
    f.t = Math.min(1, f.t + step / FLIGHT_SECONDS);
    const e = f.t < 0.5 ? 4 * f.t ** 3 : 1 - (-2 * f.t + 2) ** 3 / 2;
    // Turn the short way round, as a person would.
    const turn = Math.atan2(Math.sin(yaw - f.yaw), Math.cos(yaw - f.yaw));
    n.pos.lerpVectors(f.pos, goal.pos, e);
    place.arc(n.pos, Math.sin(Math.PI * e), f.pos.distanceTo(goal.pos));
    n.yaw = f.yaw + turn * e;
    n.pitch = THREE.MathUtils.lerp(f.pitch, pitch, e);
    n.across = THREE.MathUtils.lerp(f.across, goal.across, e);
    camera.position.copy(n.pos);
    camera.rotation.set(n.pitch, n.yaw, 0, "YXZ");
    // `across` is the horizontal angle over the part of the canvas you can see.
    const free = (camera.userData.free as number | undefined) ?? size.width;
    camera.fov = Math.min(86, (2 * Math.atan((Math.tan((n.across * Math.PI) / 360) * size.height) / free) * 180) / Math.PI);
    camera.updateProjectionMatrix();
    place.after?.(step);
    if (f.t < 1 || Math.abs(drag.current.x - s.x) + Math.abs(drag.current.y - s.y) + Math.abs(zoom.current - s.zoom) > 1e-4) invalidate();
  });
  return null;
}

