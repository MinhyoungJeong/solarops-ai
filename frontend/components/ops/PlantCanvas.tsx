"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, type MutableRefObject } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Html, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import type { WorklistItem } from "@/lib/types";
import { CIRCUIT_PLACEMENTS, displayAssetId, type GradeFilter, type SiteId } from "@/lib/site-layout";
import type { DayPeriod, MoonState } from "@/lib/solar";
import type { WeatherCondition } from "@/lib/weather-types";
import { useI18n } from "@/lib/i18n";
import { composeLook } from "@/lib/weather-look";
import { makeForestTexture, makeMountainLayers } from "@/lib/mountain-terrain";
import { InspectionHammer } from "@/components/ops/InspectionHammer";
import { InspectionRouteLayer, type InspectionRoute } from "@/components/ops/InspectionRoute";
import { WeatherEnvironment } from "@/components/ops/WeatherEnvironment";
import {
  PANEL_D,
  PANEL_THICK,
  PANEL_W,
  cellForScenario,
  getPlant,
  type LayoutModule,
  type PlantModel,
  type PropBox,
} from "@/lib/plant-geometry";

function isTaskPanel(asset: WorklistItem | undefined): asset is WorklistItem {
  return Boolean(
    asset &&
      asset.asset_type !== "circuit" &&
      (asset.queue === "urgent" || asset.queue === "inspection" || asset.queue === "review"),
  );
}

function gradeColor(asset: WorklistItem) {
  if (asset.safety_grade === "A") return "#dc2626";
  if (asset.safety_grade === "B") return "#e07a20";
  if (asset.safety_grade === "C") return "#ca8a04";
  return "#64748b";
}

function prefersReducedMotion() {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function paintTerrain(
  ctx: CanvasRenderingContext2D,
  size: number,
  seed: number,
  palette: string[],
) {
  const rand = mulberry32(seed);
  ctx.fillStyle = palette[0];
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 90; i += 1) {
    ctx.beginPath();
    ctx.fillStyle = palette[1 + Math.floor(rand() * (palette.length - 1))];
    ctx.globalAlpha = 0.12 + rand() * 0.28;
    ctx.ellipse(rand() * size, rand() * size, 12 + rand() * 48, 8 + rand() * 36, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < size * 14; i += 1) {
    ctx.fillStyle = palette[1 + Math.floor(rand() * (palette.length - 1))];
    ctx.globalAlpha = 0.08 + rand() * 0.22;
    ctx.fillRect(rand() * size, rand() * size, 1 + rand() * 3, 1 + rand() * 3);
  }
  ctx.globalAlpha = 1;
}

function makeNoiseCanvas(size: number, palette: string[], seed: number) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  paintTerrain(ctx, size, seed, palette);
  return canvas;
}

function makeCellCanvas() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  ctx.fillStyle = "#1a3144";
  ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = "#163044";
  const cols = 6;
  const rows = 2;
  const pad = 4;
  const cw = (256 - pad * 2) / cols;
  const rh = (128 - pad * 2) / rows;
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const x = pad + col * cw;
      const y = pad + row * rh;
      ctx.fillStyle = col % 2 === 0 ? "#1e3a50" : "#184056";
      ctx.fillRect(x + 1, y + 1, cw - 2, rh - 2);
      ctx.strokeStyle = "rgba(148, 175, 196, 0.28)";
      ctx.strokeRect(x + 1, y + 1, cw - 2, rh - 2);
    }
  }
  ctx.fillStyle = "rgba(203, 213, 225, 0.28)";
  ctx.fillRect(126, 6, 4, 116);
  return canvas;
}

const makeEarthCanvas = () =>
  makeNoiseCanvas(512, ["#cbb892", "#b79a72", "#d8c7a4", "#9a7d58", "#e2d3b4", "#6f7a52", "#8b7354"], 17);
const makeGravelCanvas = () =>
  makeNoiseCanvas(256, ["#b7aa93", "#9d917d", "#cfc3ad", "#8a7b66"], 8);

function useCanvasTexture(factory: () => HTMLCanvasElement, repeatX = 1, repeatY = 1) {
  const texture = useMemo(() => {
    const tex = new THREE.CanvasTexture(factory());
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = 8;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }, [factory, repeatX, repeatY]);
  useEffect(() => () => texture.dispose(), [texture]);
  return texture;
}

function InstancedBoxes({
  items,
  castShadow = false,
}: {
  items: PropBox[];
  castShadow?: boolean;
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const color = useMemo(() => new THREE.Color(), []);

  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    items.forEach((item, index) => {
      dummy.position.set(item.x, item.y ?? item.h / 2, item.z);
      dummy.rotation.set(0, item.yaw, 0);
      dummy.scale.set(item.w, item.h, item.d);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
      mesh.setColorAt(index, color.set(item.color));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [color, dummy, items]);

  if (items.length === 0) return null;
  return (
    <instancedMesh
      ref={meshRef}
      args={[undefined, undefined, items.length]}
      castShadow={castShadow}
      receiveShadow
    >
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial roughness={0.82} metalness={0.04} />
    </instancedMesh>
  );
}

function PanelField({
  cells,
  onSelect,
}: {
  cells: LayoutModule[];
  onSelect: (scenarioId: string) => void;
}) {
  const frameRef = useRef<THREE.InstancedMesh>(null);
  const glassRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  dummy.rotation.order = "YXZ";
  const cellTex = useCanvasTexture(makeCellCanvas);

  useLayoutEffect(() => {
    const frame = frameRef.current;
    const glass = glassRef.current;
    if (!frame || !glass) return;
    cells.forEach((cell, index) => {
      dummy.position.set(cell.position.x, cell.position.y, cell.position.z);
      dummy.rotation.set(-cell.tilt, cell.yaw, 0);
      dummy.updateMatrix();
      frame.setMatrixAt(index, dummy.matrix);
      dummy.position.set(cell.position.x, cell.position.y + 0.012, cell.position.z);
      dummy.updateMatrix();
      glass.setMatrixAt(index, dummy.matrix);
    });
    frame.instanceMatrix.needsUpdate = true;
    glass.instanceMatrix.needsUpdate = true;
    frame.computeBoundingSphere();
    glass.computeBoundingSphere();
  }, [cells, dummy]);

  return (
    <>
      <instancedMesh ref={frameRef} args={[undefined, undefined, cells.length]} castShadow>
        <boxGeometry args={[PANEL_W + 0.05, PANEL_THICK * 0.7, PANEL_D + 0.05]} />
        <meshStandardMaterial color="#1f2933" metalness={0.35} roughness={0.45} />
      </instancedMesh>
      <instancedMesh
        ref={glassRef}
        args={[undefined, undefined, cells.length]}
        castShadow
        receiveShadow
        onClick={(event) => {
          event.stopPropagation();
          if (event.instanceId == null) return;
          const cell = cells[event.instanceId];
          if (cell?.scenarioId) onSelect(cell.scenarioId);
        }}
      >
        <boxGeometry args={[PANEL_W - 0.05, PANEL_THICK, PANEL_D - 0.05]} />
        <meshStandardMaterial
          map={cellTex}
          color="#d5e0e8"
          metalness={0.28}
          roughness={0.32}
        />
      </instancedMesh>
    </>
  );
}

function HazardLayer({
  cells,
  assets,
  route,
  selectedId,
  onSelect,
  motionPaused,
}: {
  cells: LayoutModule[];
  assets: Map<string, WorklistItem>;
  route: InspectionRoute | null;
  selectedId: string | null;
  onSelect: (scenarioId: string) => void;
  motionPaused: boolean;
}) {
  const reduce = prefersReducedMotion();
  const pulse = useRef(0.5);
  useFrame(({ clock }) => {
    pulse.current = reduce ? 0.55 : 0.42 + Math.sin(clock.elapsedTime * 1.5) * 0.22;
  });
  const completed = new Set(route?.completedIds ?? []);
  const markers = route
    ? route.order.flatMap((id, index) => {
        const cell = cells.find((item) => item.scenarioId === id);
        const asset = assets.get(id);
        if (!cell || !asset || asset.asset_type === "circuit") return [];
        return [{ cell, asset, label: String(index + 1), current: route.currentId === id, done: completed.has(id) }];
      })
    : cells.flatMap((cell) => {
        const asset = cell.scenarioId ? assets.get(cell.scenarioId) : undefined;
        if (!cell.scenarioId || !isTaskPanel(asset)) return [];
        return [{ cell, asset, label: "!", current: false, done: false }];
      });

  return (
    <>
      {markers.map(({ cell, asset, label, current, done }) => {
        const selected = selectedId === cell.scenarioId;
        const severe = asset.safety_grade === "A" || asset.safety_grade === "B";
        const pulseClass = current
          ? `ops-pulse-live${motionPaused ? " inspection-motion-paused" : ""}`
          : !route && !reduce && severe
            ? asset.safety_grade === "A"
              ? "ops-pulse"
              : "ops-pulse-amber"
            : "";
        return (
          <group key={cell.layoutId}>
            <HazardMesh
              cell={cell}
              color={gradeColor(asset)}
              selected={selected || current}
              glow={current ? 0.48 : severe ? 0.32 : 0.12}
              pulseRef={pulse}
              onSelect={() => onSelect(cell.scenarioId!)}
            />
            <Html
              position={[cell.position.x, cell.position.y + 2.1, cell.position.z]}
              center
              zIndexRange={[40, 0]}
              style={{ pointerEvents: "auto" }}
            >
              <button
                type="button"
                onClick={() => onSelect(cell.scenarioId!)}
                data-map-marker={cell.scenarioId}
                data-marker-label={label}
                data-marker-current={current ? "true" : "false"}
                data-marker-done={done ? "true" : "false"}
                className={`relative grid h-8 min-w-8 place-items-center rounded-full px-1 text-xs font-semibold text-white shadow ${
                  current ? "ring-2 ring-red-500" : selected ? "ring-2 ring-white" : ""
                } ${pulseClass}`}
                style={{ background: gradeColor(asset) }}
              >
                {label}
                {done ? (
                  <span data-inspection-check="true" className="absolute -right-1 -top-1 grid h-3.5 w-3.5 place-items-center rounded-full bg-emerald-500 text-white ring-1 ring-white">
                    <svg viewBox="0 0 12 12" className="h-2.5 w-2.5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
                      <path d="M2.2 6.2 4.7 8.7 9.8 3.4" />
                    </svg>
                  </span>
                ) : null}
              </button>
            </Html>
          </group>
        );
      })}
    </>
  );
}

function HazardMesh({
  cell,
  color,
  selected,
  glow,
  pulseRef,
  onSelect,
}: {
  cell: LayoutModule;
  color: string;
  selected: boolean;
  glow: number;
  pulseRef: MutableRefObject<number>;
  onSelect: () => void;
}) {
  const material = useRef<THREE.MeshStandardMaterial>(null);
  const euler = useMemo(
    () => new THREE.Euler(-cell.tilt, cell.yaw, 0, "YXZ"),
    [cell.tilt, cell.yaw],
  );
  useFrame(() => {
    if (!material.current) return;
    const wave = pulseRef.current;
    material.current.emissiveIntensity = selected ? 1.35 : 0.55 + wave * 1.1;
    material.current.opacity = selected ? 0.58 : 0.22 + wave * 0.28;
  });
  const pad = 0.12 + glow;
  return (
    <mesh
      position={[cell.position.x, cell.position.y + 0.03, cell.position.z]}
      rotation={euler}
      onClick={(event) => {
        event.stopPropagation();
        onSelect();
      }}
    >
      <boxGeometry args={[PANEL_W + pad, PANEL_THICK + 0.04, PANEL_D + pad]} />
      <meshStandardMaterial
        ref={material}
        color={color}
        emissive={color}
        emissiveIntensity={0.7}
        transparent
        opacity={0.4}
        depthWrite={false}
      />
    </mesh>
  );
}

function CircuitRiskRange({
  plant,
  assets,
  filter,
  selectedId,
  onSelect,
}: {
  plant: PlantModel;
  assets: Map<string, WorklistItem>;
  filter: GradeFilter;
  selectedId: string | null;
  onSelect: (scenarioId: string) => void;
}) {
  const { t: tr } = useI18n();
  const circuits = CIRCUIT_PLACEMENTS[plant.siteId]
    .map((item) => assets.get(item.scenarioId))
    .filter(
      (asset): asset is WorklistItem =>
        asset != null && asset.safety_grade === "A",
    );
  const visible = filter === "all" || filter === "A" || filter === "B";
  const primary = circuits.find((asset) => asset.scenario_id === selectedId) ?? circuits[0];
  const reduce = prefersReducedMotion();
  const selected = Boolean(primary && selectedId === primary.scenario_id);
  const wash = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: "#dc2626",
        transparent: true,
        opacity: 0.07,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
    [],
  );
  const rim = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: "#dc2626",
        transparent: true,
        opacity: 0.48,
        depthWrite: false,
      }),
    [],
  );
  useFrame(({ clock }) => {
    const wave = reduce ? 0.5 : 0.38 + Math.sin(clock.elapsedTime * 1.35) * 0.18;
    wash.opacity = 0.05 + wave * 0.05;
    rim.opacity = (selected ? 0.58 : 0.4) + wave * 0.26;
  });
  useEffect(() => {
    return () => {
      wash.dispose();
      rim.dispose();
    };
  }, [wash, rim]);

  if (!primary || !visible) return null;

  const pad = 10.5;
  const { minX, maxX, minZ, maxZ } = plant.extent;
  const x0 = minX - pad;
  const x1 = maxX + pad;
  const z0 = minZ - pad;
  const z1 = maxZ + pad;
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  const w = x1 - x0;
  const d = z1 - z0;
  const t = 0.55;
  const h = 1.65;
  const skipRay = () => {};

  return (
    <group>
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[cx, 0.07, cz]}
        renderOrder={1}
        material={wash}
        raycast={skipRay}
      >
        <planeGeometry args={[w, d]} />
      </mesh>
      {[
        { x: cx, z: z0, w, d: t },
        { x: cx, z: z1, w, d: t },
        { x: x0, z: cz, w: t, d },
        { x: x1, z: cz, w: t, d },
      ].map((wall, index) => (
        <mesh
          key={index}
          position={[wall.x, h / 2, wall.z]}
          renderOrder={2}
          material={rim}
          raycast={skipRay}
        >
          <boxGeometry args={[wall.w, h, wall.d]} />
        </mesh>
      ))}
      <Html
        position={[x0 + 6, 3.4, z1 + 1.2]}
        center
        zIndexRange={[50, 0]}
        style={{ pointerEvents: "auto" }}
      >
        <button
          type="button"
          onClick={() => onSelect(primary.scenario_id)}
          className={`max-w-[16rem] rounded-md px-3 py-2 text-left text-white shadow ${
            selectedId === primary.scenario_id ? "bg-red-700 ring-2 ring-white" : "bg-red-700/90"
          }`}
        >
          <p className="text-sm font-medium">{tr("map.circuitTitle")}</p>
          <p className="mt-0.5 text-xs text-white/85">{tr("map.circuitBody")}</p>
        </button>
      </Html>
    </group>
  );
}

function Buildings({ items }: { items: PropBox[] }) {
  return (
    <>
      {items.map((box, index) => (
        <group key={`${box.x}-${box.z}-${index}`} position={[box.x, 0, box.z]} rotation={[0, box.yaw, 0]}>
          <mesh position={[0, box.h / 2, 0]} castShadow receiveShadow>
            <boxGeometry args={[box.w, box.h, box.d]} />
            <meshStandardMaterial color={box.color} roughness={0.9} metalness={0.02} />
          </mesh>
          <mesh position={[0, box.h + 0.16, 0]} castShadow>
            <boxGeometry args={[box.w + 0.35, 0.32, box.d + 0.35]} />
            <meshStandardMaterial color="#6d6458" roughness={0.88} />
          </mesh>
        </group>
      ))}
    </>
  );
}

function Mountains({
  nearMat,
  farMat,
}: {
  nearMat: MutableRefObject<THREE.MeshStandardMaterial | null>;
  farMat: MutableRefObject<THREE.MeshStandardMaterial | null>;
}) {
  const layers = useMemo(() => makeMountainLayers(), []);
  const forest = useMemo(() => makeForestTexture(), []);
  useEffect(
    () => () => {
      layers.near.dispose();
      layers.far.dispose();
      forest.dispose();
    },
    [layers, forest],
  );
  return (
    <>
      <mesh geometry={layers.near}>
        <meshStandardMaterial
          ref={(el) => {
            nearMat.current = el;
          }}
          map={forest}
          vertexColors
          color="#c3d2b6"
          roughness={0.94}
          metalness={0.02}
        />
      </mesh>
      <mesh geometry={layers.far}>
        <meshStandardMaterial
          ref={(el) => {
            farMat.current = el;
          }}
          map={forest}
          vertexColors
          color="#b0c0bc"
          roughness={0.97}
          metalness={0}
        />
      </mesh>
    </>
  );
}

function Ground({
  patches,
  wetTarget,
  nightDark,
  hillNear,
  hillFar,
}: {
  patches: ReturnType<typeof getPlant>["patches"];
  wetTarget: number;
  nightDark: number;
  hillNear: string;
  hillFar: string;
}) {
  const earth = useCanvasTexture(makeEarthCanvas, 4, 4);
  const gravel = useCanvasTexture(makeGravelCanvas, 8, 8);
  const earthMat = useRef<THREE.MeshStandardMaterial>(null);
  const nearMat = useRef<THREE.MeshStandardMaterial | null>(null);
  const farMat = useRef<THREE.MeshStandardMaterial | null>(null);
  const wet = useRef(0);
  const dark = useRef(0);
  const near = useRef(new THREE.Color(hillNear));
  const far = useRef(new THREE.Color(hillFar));
  useFrame((_, delta) => {
    wet.current += (wetTarget - wet.current) * Math.min(1, delta * 0.7);
    dark.current += (nightDark - dark.current) * Math.min(1, delta * 0.7);
    if (earthMat.current) {
      earthMat.current.color
        .set("#d2c4a4")
        .lerp(new THREE.Color("#5f584e"), wet.current)
        .lerp(new THREE.Color("#161c26"), dark.current);
      earthMat.current.roughness = 0.97 - wet.current * 0.38;
      earthMat.current.metalness = wet.current * 0.12;
    }
    near.current.lerp(new THREE.Color(hillNear), Math.min(1, delta * 0.7));
    far.current.lerp(new THREE.Color(hillFar), Math.min(1, delta * 0.7));
    if (nearMat.current) nearMat.current.color.copy(near.current);
    if (farMat.current) farMat.current.color.copy(far.current);
  });
  return (
    <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
        <planeGeometry args={[720, 720]} />
        <meshStandardMaterial ref={earthMat} map={earth} color="#d2c4a4" roughness={0.97} />
      </mesh>
      <Mountains nearMat={nearMat} farMat={farMat} />
      {patches.map((patch, index) => (
        <mesh
          key={`${patch.kind}-${index}`}
          rotation={[-Math.PI / 2, 0, patch.yaw]}
          position={[patch.x, 0.04, patch.z]}
        >
          <planeGeometry args={[patch.w, patch.d]} />
          <meshStandardMaterial
            map={patch.kind === "gravel" || patch.kind === "dirt" ? gravel : undefined}
            color={
              patch.kind === "road"
                ? "#9a8f82"
                : patch.kind === "concrete"
                  ? "#c5c1b8"
                  : patch.kind === "dirt"
                    ? "#b89a72"
                    : "#c4b496"
            }
            roughness={0.94}
          />
        </mesh>
      ))}
    </>
  );
}

function CameraRig({
  siteId,
  home,
  selectedId,
  focusNonce,
  resetNonce,
  zoomNonce,
  zoomIn,
}: {
  siteId: SiteId;
  home: ReturnType<typeof getPlant>["home"];
  selectedId: string | null;
  focusNonce: number;
  resetNonce: number;
  zoomNonce: number;
  zoomIn: boolean;
}) {
  const { camera } = useThree();
  const controls = useThree((state) => state.controls) as OrbitControlsImpl | null;
  const anim = useRef<{
    t: number;
    fromPos: THREE.Vector3;
    toPos: THREE.Vector3;
    fromTarget: THREE.Vector3;
    toTarget: THREE.Vector3;
  } | null>(null);

  const applyHome = () => {
    camera.position.set(...home.position);
    if (controls) {
      controls.target.set(...home.target);
      controls.update();
    }
  };

  useEffect(() => {
    camera.position.set(...home.position);
    if (!controls) return;
    controls.target.set(...home.target);
    controls.update();
  }, [camera, controls, home, siteId]);

  useEffect(() => {
    if (!resetNonce) return;
    applyHome();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetNonce]);

  useEffect(() => {
    if (!zoomNonce || !controls) return;
    const dir = camera.position.clone().sub(controls.target);
    dir.multiplyScalar(zoomIn ? 0.82 : 1.22);
    const next = controls.target.clone().add(dir);
    const dist = next.distanceTo(controls.target);
    if (dist < 8 || dist > 160) return;
    camera.position.copy(next);
    controls.update();
  }, [camera, controls, zoomIn, zoomNonce]);

  useEffect(() => {
    if (!focusNonce || !selectedId || !controls) return;
    const cell = cellForScenario(siteId, selectedId);
    if (!cell) return;
    const back = new THREE.Vector3(8, 0, 11).applyAxisAngle(new THREE.Vector3(0, 1, 0), cell.yaw);
    anim.current = {
      t: 0,
      fromPos: camera.position.clone(),
      toPos: new THREE.Vector3(
        cell.position.x + back.x,
        cell.position.y + 6.4,
        cell.position.z + back.z,
      ),
      fromTarget: controls.target.clone(),
      toTarget: new THREE.Vector3(cell.position.x, cell.position.y, cell.position.z),
    };
  }, [camera, controls, focusNonce, selectedId, siteId]);

  useFrame((_, delta) => {
    if (!anim.current || !controls) return;
    anim.current.t = Math.min(1, anim.current.t + delta * 1.35);
    const k = 1 - (1 - anim.current.t) ** 3;
    camera.position.lerpVectors(anim.current.fromPos, anim.current.toPos, k);
    controls.target.lerpVectors(anim.current.fromTarget, anim.current.toTarget, k);
    controls.update();
    if (anim.current.t >= 1) anim.current = null;
  });

  return (
    <OrbitControls
      makeDefault
      enableDamping
      dampingFactor={0.08}
      minDistance={8}
      maxDistance={150}
      minPolarAngle={0.28}
      maxPolarAngle={Math.PI / 2 + 0.28}
    />
  );
}

type InspectionMode = "accepted" | "panel" | "recording";

function InspectionFocus({
  siteId,
  scenarioId,
  label,
  mode,
  paused,
}: {
  siteId: SiteId;
  scenarioId: string | null;
  label: string;
  mode: InspectionMode | null;
  paused: boolean;
}) {
  const { t } = useI18n();
  const cell = scenarioId && mode ? cellForScenario(siteId, scenarioId) : null;
  const reduce = prefersReducedMotion();
  const glow = useRef<THREE.MeshBasicMaterial>(null);
  const edge = useRef<THREE.LineBasicMaterial>(null);
  const ringA = useRef<THREE.Mesh>(null);
  const ringB = useRef<THREE.Mesh>(null);
  const ringMatA = useRef<THREE.MeshBasicMaterial>(null);
  const ringMatB = useRef<THREE.MeshBasicMaterial>(null);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const edges = useMemo(() => {
    const box = new THREE.BoxGeometry(PANEL_W + 0.34, PANEL_THICK + 0.16, PANEL_D + 0.34);
    const geometry = new THREE.EdgesGeometry(box);
    box.dispose();
    return geometry;
  }, []);
  const euler = useMemo(
    () => new THREE.Euler(-(cell?.tilt ?? 0), cell?.yaw ?? 0, 0, "YXZ"),
    [cell?.tilt, cell?.yaw],
  );
  useEffect(() => () => edges.dispose(), [edges]);
  useFrame(({ clock }) => {
    const live = mode === "panel" || mode === "recording";
    if (!live || reduce || pausedRef.current) return;
    const cycle = (clock.elapsedTime % 1.75) / 1.75;
    const wave = 0.5 + 0.5 * Math.sin(cycle * Math.PI * 2);
    if (glow.current) glow.current.opacity = 0.42 + wave * 0.4;
    if (edge.current) edge.current.opacity = 0.78 + wave * 0.22;
    [ringA, ringB].forEach((ring, index) => {
      const material = index === 0 ? ringMatA.current : ringMatB.current;
      const phase = (cycle + index * 0.5) % 1;
      if (ring.current) ring.current.scale.set(0.86 + phase * 0.16, 0.95 + phase * 0.7, 1);
      if (material) material.opacity = (1 - phase) * 0.55;
    });
  });
  if (!cell || !mode) return null;
  const live = mode === "panel" || mode === "recording";
  const status = mode === "recording" ? t("focus.recording") : mode === "accepted" ? t("focus.accepted") : t("focus.inspecting");
  return (
    <group>
      {live ? (
        <Html position={[cell.position.x, cell.position.y + 0.15, cell.position.z]} center zIndexRange={[24, 0]} style={{ pointerEvents: "none" }}>
          <div className={`relative h-6 w-6 ${paused ? "inspection-motion-paused" : ""}`} data-inspection-ring="true">
            <span className="inspection-screen-ring" />
            <span className="inspection-screen-ring inspection-screen-ring-late" />
          </div>
        </Html>
      ) : null}
      {live ? (
        <group position={[cell.position.x, cell.position.y + 0.08, cell.position.z]}>
          {[ringA, ringB].map((ring, index) => (
            <mesh key={index} ref={ring} scale={[0.86, 0.95, 1]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={3} raycast={() => null}>
              <ringGeometry args={[1.05, 1.22, 64]} />
              <meshBasicMaterial
                ref={index === 0 ? ringMatA : ringMatB}
                color="#a5f3fc"
                transparent
                opacity={0.4}
                depthWrite={false}
                toneMapped={false}
                side={THREE.DoubleSide}
              />
            </mesh>
          ))}
        </group>
      ) : null}
      <group position={[cell.position.x, cell.position.y + 0.04, cell.position.z]} rotation={euler}>
        {live ? (
          <>
            <mesh renderOrder={4} raycast={() => null}>
              <boxGeometry args={[PANEL_W + 0.46, PANEL_THICK + 0.22, PANEL_D + 0.46]} />
              <meshBasicMaterial ref={glow} color="#67e8f9" transparent opacity={0.55} depthWrite={false} toneMapped={false} />
            </mesh>
            <lineSegments geometry={edges} renderOrder={5} raycast={() => null}>
              <lineBasicMaterial ref={edge} color="#ecfeff" transparent opacity={1} toneMapped={false} />
            </lineSegments>
          </>
        ) : null}
      </group>
      <Html position={[cell.position.x, cell.position.y + 18, cell.position.z]} center zIndexRange={[30, 0]} style={{ pointerEvents: "none" }}>
        <div className={`flex flex-col items-center ${paused ? "inspection-motion-paused" : ""}`} data-inspection-panel={cell.scenarioId} data-inspection-mode={mode}>
          {mode === "panel" ? (
            <div className="mb-1">
              <InspectionHammer paused={paused} />
            </div>
          ) : null}
          <div className="whitespace-nowrap rounded-full bg-ink/90 px-3 py-1.5 text-[13px] font-semibold text-white shadow-lg ring-2 ring-white">
            <span className={`mr-2 inline-block h-1.5 w-1.5 rounded-full bg-cyan-200 align-middle ${live ? "inspection-status-dot" : ""}`} />
            <span className="font-mono">{label}</span>
            <span className="mx-1.5 text-white/70">·</span>
            {status}
          </div>
        </div>
      </Html>
    </group>
  );
}

function Scene({
  siteId,
  assets,
  selectedId,
  filter,
  focusNonce,
  resetNonce,
  zoomNonce,
  zoomIn,
  weather,
  period,
  sun,
  moon,
  onSelect,
  activePanelId,
  inspectionMode,
  motionPaused,
  route,
}: {
  siteId: SiteId;
  assets: WorklistItem[];
  selectedId: string | null;
  filter: GradeFilter;
  focusNonce: number;
  resetNonce: number;
  zoomNonce: number;
  zoomIn: boolean;
  weather: WeatherCondition;
  period: DayPeriod;
  sun: [number, number, number];
  moon: MoonState;
  onSelect: (scenarioId: string) => void;
  activePanelId: string | null;
  inspectionMode: "accepted" | "panel" | "recording" | null;
  motionPaused: boolean;
  route: InspectionRoute | null;
}) {
  const plant = getPlant(siteId);
  const byScenario = useMemo(
    () => new Map(assets.map((asset) => [asset.scenario_id, asset])),
    [assets],
  );

  return (
    <>
      <WeatherEnvironment condition={weather} period={period} sun={sun} moon={moon} />
      <CameraRig
        siteId={siteId}
        home={plant.home}
        selectedId={selectedId}
        focusNonce={focusNonce}
        resetNonce={resetNonce}
        zoomNonce={zoomNonce}
        zoomIn={zoomIn}
      />
      <Ground
        patches={plant.patches}
        wetTarget={composeLook(weather, period, sun).wet}
        nightDark={composeLook(weather, period, sun).groundDark}
        hillNear={composeLook(weather, period, sun).hillNear}
        hillFar={composeLook(weather, period, sun).hillFar}
      />
      <InstancedBoxes items={plant.racks} />
      <InstancedBoxes items={plant.posts} />
      <InstancedBoxes items={plant.fences} />
      <InstancedBoxes items={plant.inverters} castShadow />
      <Buildings items={plant.buildings} />
      <PanelField cells={plant.cells} onSelect={onSelect} />
      <HazardLayer
        cells={plant.flagged}
        assets={byScenario}
        route={route}
        selectedId={selectedId}
        onSelect={onSelect}
        motionPaused={motionPaused}
      />
      <InspectionRouteLayer siteId={siteId} route={route} />
      <CircuitRiskRange
        plant={plant}
        assets={byScenario}
        filter={filter}
        selectedId={selectedId}
        onSelect={onSelect}
      />
      <InspectionFocus
        siteId={siteId}
        scenarioId={activePanelId}
        label={activePanelId ? displayAssetId(byScenario.get(activePanelId)?.asset_id ?? activePanelId) : ""}
        mode={inspectionMode}
        paused={motionPaused}
      />
    </>
  );
}

export function PlantCanvas({
  siteId,
  assets,
  selectedId,
  filter,
  focusNonce,
  resetNonce,
  zoomNonce,
  zoomIn,
  weather,
  period,
  sun,
  moon,
  onSelect,
  activePanelId = null,
  inspectionMode = null,
  motionPaused = false,
  route = null,
}: {
  siteId: SiteId;
  assets: WorklistItem[];
  selectedId: string | null;
  filter: GradeFilter;
  focusNonce: number;
  resetNonce: number;
  zoomNonce: number;
  zoomIn: boolean;
  weather: WeatherCondition;
  period: DayPeriod;
  sun: [number, number, number];
  moon: MoonState;
  onSelect: (scenarioId: string) => void;
  activePanelId?: string | null;
  inspectionMode?: "accepted" | "panel" | "recording" | null;
  motionPaused?: boolean;
  route?: InspectionRoute | null;
}) {
  return (
    <Canvas
      className="h-full w-full touch-none"
      shadows="soft"
      dpr={[1, 1.5]}
      camera={{ fov: 42, near: 0.4, far: 560, position: [62, 72, 78] }}
      gl={{ antialias: true, alpha: false, powerPreference: "high-performance" }}
    >
      <Scene
        key={siteId}
        siteId={siteId}
        assets={assets}
        selectedId={selectedId}
        filter={filter}
        focusNonce={focusNonce}
        resetNonce={resetNonce}
        zoomNonce={zoomNonce}
        zoomIn={zoomIn}
        weather={weather}
        period={period}
        sun={sun}
        moon={moon}
        onSelect={onSelect}
        activePanelId={activePanelId}
        inspectionMode={inspectionMode}
        motionPaused={motionPaused}
        route={route}
      />
    </Canvas>
  );
}
