"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, type MutableRefObject } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Html, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import type { SafetyOptimizeAsset } from "@/lib/types";
import { type GradeFilter, type SiteId } from "@/lib/site-layout";
import {
  PANEL_D,
  PANEL_THICK,
  PANEL_W,
  cellForScenario,
  getPlant,
  type LayoutModule,
  type PropBox,
  type TreeSpec,
} from "@/lib/plant-geometry";

function matchesFilter(asset: SafetyOptimizeAsset | undefined, filter: GradeFilter) {
  if (filter === "all") return true;
  if (!asset) return false;
  if (filter === "review") {
    return asset.cp_status === "top2" || asset.cp_status === "uncertain" || asset.in_needs_review;
  }
  return asset.safety_grade === filter;
}

function overlayTone(asset: SafetyOptimizeAsset | undefined) {
  const review =
    asset?.cp_status === "top2" || asset?.cp_status === "uncertain" || asset?.in_needs_review;
  if (review && asset?.safety_grade !== "A") {
    return { color: "#7c3aed", mark: "?", pulse: true };
  }
  if (asset?.safety_grade === "A") return { color: "#dc2626", mark: "A", pulse: true };
  if (asset?.safety_grade === "B") return { color: "#e07a20", mark: "B", pulse: true };
  if (asset?.safety_grade === "C") return { color: "#ca8a04", mark: "C", pulse: true };
  if (review) return { color: "#7c3aed", mark: "?", pulse: false };
  return null;
}

function prefersReducedMotion() {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function makeNoiseCanvas(size: number, c0: string, c1: string, c2: string) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  ctx.fillStyle = c0;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < size * 18; i += 1) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 0.6 + Math.random() * 2.4;
    ctx.fillStyle = Math.random() > 0.5 ? c1 : c2;
    ctx.globalAlpha = 0.12 + Math.random() * 0.22;
    ctx.fillRect(x, y, r, r);
  }
  ctx.globalAlpha = 1;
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

const makeGrassCanvas = () => makeNoiseCanvas(256, "#6e7d52", "#5d6c45", "#829265");
const makeGravelCanvas = () => makeNoiseCanvas(128, "#b7aa93", "#9d917d", "#cfc3ad");

function useCanvasTexture(factory: () => HTMLCanvasElement, repeatX = 1, repeatY = 1) {
  const texture = useMemo(() => {
    const tex = new THREE.CanvasTexture(factory());
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = 4;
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

function Trees({ trees }: { trees: TreeSpec[] }) {
  const trunkRef = useRef<THREE.InstancedMesh>(null);
  const crownRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useLayoutEffect(() => {
    const trunks = trunkRef.current;
    const crowns = crownRef.current;
    if (!trunks || !crowns) return;
    trees.forEach((tree, index) => {
      dummy.position.set(tree.x, 0.55 * tree.scale, tree.z);
      dummy.scale.set(tree.scale, tree.scale, tree.scale);
      dummy.rotation.set(0, index * 0.7, 0);
      dummy.updateMatrix();
      trunks.setMatrixAt(index, dummy.matrix);
      dummy.position.set(tree.x, 1.55 * tree.scale, tree.z);
      dummy.updateMatrix();
      crowns.setMatrixAt(index, dummy.matrix);
    });
    trunks.instanceMatrix.needsUpdate = true;
    crowns.instanceMatrix.needsUpdate = true;
  }, [dummy, trees]);

  if (trees.length === 0) return null;
  return (
    <>
      <instancedMesh ref={trunkRef} args={[undefined, undefined, trees.length]} castShadow>
        <cylinderGeometry args={[0.11, 0.16, 1.15, 5]} />
        <meshStandardMaterial color="#5b4638" roughness={0.95} />
      </instancedMesh>
      <instancedMesh ref={crownRef} args={[undefined, undefined, trees.length]} castShadow>
        <coneGeometry args={[0.85, 1.8, 6]} />
        <meshStandardMaterial color="#3d5638" roughness={0.9} />
      </instancedMesh>
    </>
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
  filter,
  selectedId,
  onSelect,
}: {
  cells: LayoutModule[];
  assets: Map<string, SafetyOptimizeAsset>;
  filter: GradeFilter;
  selectedId: string | null;
  onSelect: (scenarioId: string) => void;
}) {
  const reduce = prefersReducedMotion();
  const pulse = useRef(0.5);
  useFrame(({ clock }) => {
    pulse.current = reduce ? 0.55 : 0.42 + Math.sin(clock.elapsedTime * 1.5) * 0.22;
  });

  return (
    <>
      {cells.map((cell) => {
        const asset = assets.get(cell.scenarioId ?? "");
        if (!matchesFilter(asset, filter)) return null;
        const tone = overlayTone(asset);
        if (!tone || !cell.scenarioId) return null;
        const selected = selectedId === cell.scenarioId;
        return (
          <group key={cell.layoutId}>
            <HazardMesh
              cell={cell}
              color={tone.color}
              selected={selected}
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
                className={`grid h-7 w-7 place-items-center rounded-full text-[11px] font-semibold text-white shadow ${
                  selected ? "ring-2 ring-white" : ""
                } ${!reduce && tone.pulse ? "ops-pulse" : ""}`}
                style={{ background: tone.color }}
              >
                {tone.mark}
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
  pulseRef,
  onSelect,
}: {
  cell: LayoutModule;
  color: string;
  selected: boolean;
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
    material.current.emissiveIntensity = selected ? 0.95 : pulseRef.current;
    material.current.opacity = selected ? 0.5 : 0.28 + pulseRef.current * 0.15;
  });
  return (
    <mesh
      position={[cell.position.x, cell.position.y + 0.02, cell.position.z]}
      rotation={euler}
      onClick={(event) => {
        event.stopPropagation();
        onSelect();
      }}
    >
      <boxGeometry args={[PANEL_W + 0.1, PANEL_THICK + 0.03, PANEL_D + 0.1]} />
      <meshStandardMaterial
        ref={material}
        color={color}
        emissive={color}
        emissiveIntensity={selected ? 0.9 : 0.45}
        transparent
        opacity={0.34}
        depthWrite={false}
      />
    </mesh>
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

function Ground({ patches }: { patches: ReturnType<typeof getPlant>["patches"] }) {
  const grass = useCanvasTexture(makeGrassCanvas, 48, 48);
  const gravel = useCanvasTexture(makeGravelCanvas, 8, 8);
  return (
    <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <planeGeometry args={[420, 420]} />
        <meshStandardMaterial map={grass} color="#c5c0a8" roughness={0.95} />
      </mesh>
      {patches.map((patch, index) => (
        <mesh
          key={`${patch.kind}-${index}`}
          rotation={[-Math.PI / 2, 0, patch.yaw]}
          position={[patch.x, 0.025, patch.z]}
          receiveShadow
        >
          <planeGeometry args={[patch.w, patch.d]} />
          <meshStandardMaterial
            map={patch.kind === "gravel" || patch.kind === "dirt" ? gravel : undefined}
            color={
              patch.kind === "road"
                ? "#8d8680"
                : patch.kind === "concrete"
                  ? "#c5c1b8"
                  : patch.kind === "dirt"
                    ? "#a89072"
                    : "#b7aa93"
            }
            roughness={0.92}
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
      maxPolarAngle={Math.PI / 2 - 0.08}
    />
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
  onSelect,
}: {
  siteId: SiteId;
  assets: SafetyOptimizeAsset[];
  selectedId: string | null;
  filter: GradeFilter;
  focusNonce: number;
  resetNonce: number;
  zoomNonce: number;
  zoomIn: boolean;
  onSelect: (scenarioId: string) => void;
}) {
  const plant = getPlant(siteId);
  const byScenario = useMemo(
    () => new Map(assets.map((asset) => [asset.scenario_id, asset])),
    [assets],
  );

  return (
    <>
      <color attach="background" args={["#8e9b82"]} />
      <fog attach="fog" args={["#8e9b82", 90, 240]} />
      <hemisphereLight args={["#d7e3ef", "#6a754f", 0.72]} />
      <directionalLight
        position={[55, 68, 28]}
        intensity={1.4}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.00035}
        shadow-camera-near={2}
        shadow-camera-far={220}
        shadow-camera-left={-95}
        shadow-camera-right={95}
        shadow-camera-top={95}
        shadow-camera-bottom={-95}
      />
      <ambientLight intensity={0.18} />
      <CameraRig
        siteId={siteId}
        home={plant.home}
        selectedId={selectedId}
        focusNonce={focusNonce}
        resetNonce={resetNonce}
        zoomNonce={zoomNonce}
        zoomIn={zoomIn}
      />
      <Ground patches={plant.patches} />
      <InstancedBoxes items={plant.racks} />
      <InstancedBoxes items={plant.posts} />
      <InstancedBoxes items={plant.fences} />
      <InstancedBoxes items={plant.inverters} castShadow />
      <Buildings items={plant.buildings} />
      <Trees trees={plant.trees} />
      <PanelField cells={plant.cells} onSelect={onSelect} />
      <HazardLayer
        cells={plant.flagged}
        assets={byScenario}
        filter={filter}
        selectedId={selectedId}
        onSelect={onSelect}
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
  onSelect,
}: {
  siteId: SiteId;
  assets: SafetyOptimizeAsset[];
  selectedId: string | null;
  filter: GradeFilter;
  focusNonce: number;
  resetNonce: number;
  zoomNonce: number;
  zoomIn: boolean;
  onSelect: (scenarioId: string) => void;
}) {
  return (
    <Canvas
      className="h-full w-full touch-none"
      shadows
      dpr={[1, 1.5]}
      camera={{ fov: 42, near: 0.4, far: 420, position: [62, 72, 78] }}
      gl={{ antialias: true, powerPreference: "high-performance" }}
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
        onSelect={onSelect}
      />
    </Canvas>
  );
}
