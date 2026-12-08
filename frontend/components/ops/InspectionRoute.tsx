"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { cellForScenario } from "@/lib/plant-geometry";
import type { SiteId } from "@/lib/site-layout";

export type InspectionRoute = {
  order: string[];
  currentId: string | null;
  completedIds: string[];
  animate: boolean;
  paused: boolean;
};

type SegmentStatus = "done" | "active" | "wait";

type Segment = {
  key: string;
  from: string;
  to: string;
  status: SegmentStatus;
  start: [number, number, number];
  end: [number, number, number];
};

const LIFT = 1.7;

function pointOf(siteId: SiteId, scenarioId: string): [number, number, number] | null {
  const cell = cellForScenario(siteId, scenarioId);
  if (!cell) return null;
  return [cell.position.x, cell.position.y + LIFT, cell.position.z];
}

function buildSegments(siteId: SiteId, route: InspectionRoute): Segment[] {
  const completed = new Set(route.completedIds);
  const currentIndex = route.currentId ? route.order.indexOf(route.currentId) : -1;
  const allDone = route.order.length > 0 && route.order.every((id) => completed.has(id));
  const segments: Segment[] = [];
  for (let index = 0; index < route.order.length - 1; index += 1) {
    const from = route.order[index];
    const to = route.order[index + 1];
    const start = pointOf(siteId, from);
    const end = pointOf(siteId, to);
    if (!start || !end) continue;
    const endIndex = index + 1;
    let status: SegmentStatus = "wait";
    if (allDone || (currentIndex >= 0 && endIndex < currentIndex)) status = "done";
    else if (currentIndex === endIndex) status = "active";
    segments.push({ key: `${from}:${to}`, from, to, status, start, end });
  }
  return segments;
}

function RouteSegment({
  segment,
  moving,
}: {
  segment: Segment;
  moving: boolean;
}) {
  const color = segment.status === "done" ? "#34d399" : segment.status === "active" ? "#7dd3fc" : "#cbd5e1";
  const geometry = useMemo(() => new THREE.BufferGeometry(), []);
  const material = useMemo(
    () =>
      new THREE.LineDashedMaterial({
        color,
        dashSize: 0.85,
        gapSize: 0.55,
        toneMapped: false,
        fog: false,
      }),
    [],
  );
  const line = useMemo(() => {
    const object = new THREE.Line(geometry, material);
    object.frustumCulled = false;
    object.renderOrder = 8;
    object.name = "inspection-route";
    return object;
  }, [geometry, material]);
  const glow = useRef<THREE.Group>(null);
  const travel = useRef(0);
  const phase = useRef(0);
  const baseDistance = useRef<Float32Array | null>(null);

  useLayoutEffect(() => {
    material.color.set(color);
    geometry.setFromPoints([new THREE.Vector3(...segment.start), new THREE.Vector3(...segment.end)]);
    geometry.computeBoundingSphere();
    line.computeLineDistances();
    const distances = geometry.getAttribute("lineDistance");
    baseDistance.current = distances ? new Float32Array(distances.array) : null;
    line.userData = { from: segment.from, to: segment.to, status: segment.status };
  }, [geometry, line, material, color, segment]);

  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );

  useFrame((_, delta) => {
    const step = Math.min(delta, 0.05);
    if (moving) {
      const base = baseDistance.current;
      const distances = geometry.getAttribute("lineDistance") as THREE.BufferAttribute | undefined;
      if (base && distances) {
        phase.current += step * 1.35;
        const array = distances.array as Float32Array;
        for (let index = 0; index < array.length; index += 1) array[index] = base[index] - phase.current;
        distances.needsUpdate = true;
      }
      travel.current = (travel.current + step * 0.22) % 1;
    }
    if (!glow.current) return;
    const t = travel.current;
    glow.current.position.set(
      segment.start[0] + (segment.end[0] - segment.start[0]) * t,
      segment.start[1] + (segment.end[1] - segment.start[1]) * t,
      segment.start[2] + (segment.end[2] - segment.start[2]) * t,
    );
  });

  return (
    <group>
      <primitive object={line} />
      {segment.status === "active" ? (
        <group ref={glow}>
          <mesh>
            <sphereGeometry args={[0.62, 14, 14]} />
            <meshBasicMaterial color="#e0f2fe" transparent opacity={0.42} toneMapped={false} depthWrite={false} fog={false} />
          </mesh>
          <mesh>
            <sphereGeometry args={[0.26, 12, 12]} />
            <meshBasicMaterial color="#f8fafc" toneMapped={false} fog={false} />
          </mesh>
        </group>
      ) : null}
    </group>
  );
}

export function InspectionRouteLayer({
  siteId,
  route,
}: {
  siteId: SiteId;
  route: InspectionRoute | null;
}) {
  const orderKey = route?.order.join("\u001f") ?? "";
  const completedKey = route?.completedIds.join("\u001f") ?? "";
  const currentId = route?.currentId ?? null;
  const segments = useMemo(() => {
    if (!orderKey) return [];
    return buildSegments(siteId, {
      order: orderKey.split("\u001f"),
      currentId,
      completedIds: completedKey ? completedKey.split("\u001f") : [],
      animate: false,
      paused: false,
    });
  }, [siteId, orderKey, completedKey, currentId]);
  if (!route || segments.length === 0) return null;
  const moving = route.animate && !route.paused;
  return (
    <group name="inspection-route-layer">
      {segments.map((segment) => (
        <RouteSegment key={segment.key} segment={segment} moving={moving && segment.status === "active"} />
      ))}
    </group>
  );
}
