"use client";

import { useEffect, useMemo, useRef, type MutableRefObject } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { MoonState } from "@/lib/solar";
import type { WeatherCondition } from "@/lib/weather-types";
import type { WeatherLook } from "@/lib/weather-look";

function prefersReducedMotion() {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function starVisibility(condition: WeatherCondition) {
  if (condition === "CLEAR") return 0.72;
  if (condition === "PARTLY_CLOUDY") return 0.28;
  if (condition === "UNKNOWN") return 0.16;
  return 0;
}

function moonVisibility(condition: WeatherCondition, fraction: number) {
  const weather =
    condition === "CLEAR"
      ? 1
      : condition === "PARTLY_CLOUDY"
        ? 0.62
        : condition === "CLOUDY"
          ? 0.28
          : 0.1;
  return weather * (0.42 + fraction * 0.58);
}

function makeVeilTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.clearRect(0, 0, 256, 128);
  for (let i = 0; i < 7; i += 1) {
    const x = 20 + ((i * 41) % 210);
    const y = 28 + ((i * 19) % 70);
    const rx = 38 + (i % 3) * 18;
    const ry = 12 + (i % 4) * 6;
    const g = ctx.createRadialGradient(x, y, 2, x, y, rx);
    g.addColorStop(0, "rgba(210,222,232,0.28)");
    g.addColorStop(0.45, "rgba(170,186,204,0.12)");
    g.addColorStop(1, "rgba(170,186,204,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, (i * 0.4) % 1.2, 0, Math.PI * 2);
    ctx.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

function Stars({ opacity }: { opacity: number }) {
  const material = useRef<THREE.PointsMaterial>(null);
  const geometry = useMemo(() => {
    const count = 70;
    const positions = new Float32Array(count * 3);
    const rand = (seed: number) => {
      const x = Math.sin(seed * 127.1) * 43758.5453;
      return x - Math.floor(x);
    };
    for (let i = 0; i < count; i += 1) {
      const theta = -2.72 + rand(i + 1) * 1.5;
      const phi = 1.08 + rand(i + 17) * 0.28;
      const r = 240;
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = Math.max(36, r * Math.cos(phi) + 22);
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    return geo;
  }, []);

  useFrame(() => {
    if (material.current) material.current.opacity = opacity;
  });

  if (opacity < 0.03) return null;
  return (
    <points geometry={geometry} frustumCulled={false} raycast={() => {}}>
      <pointsMaterial
        ref={material}
        color="#e4ecf4"
        size={3.4}
        sizeAttenuation={false}
        transparent
        opacity={opacity}
        depthWrite={false}
        fog={false}
      />
    </points>
  );
}

function Moon({ moon, intensity }: { moon: MoonState; intensity: number }) {
  const mat = useRef<THREE.MeshBasicMaterial>(null);
  useFrame(() => {
    if (mat.current) mat.current.opacity = 0.55 + intensity * 0.4;
  });
  if (!moon.visible || intensity < 0.04) return null;
  return (
    <mesh position={moon.position} renderOrder={-12} frustumCulled={false} raycast={() => {}}>
      <sphereGeometry args={[3.4, 24, 18]} />
      <meshBasicMaterial
        ref={mat}
        color="#e8eef5"
        transparent
        opacity={0.9}
        depthWrite={false}
        fog={false}
      />
    </mesh>
  );
}

function VeilClouds({ look }: { look: MutableRefObject<WeatherLook> }) {
  const group = useRef<THREE.Group>(null);
  const mats = useRef<THREE.MeshBasicMaterial[]>([]);
  const texture = useMemo(() => makeVeilTexture(), []);
  const reduce = prefersReducedMotion();

  useEffect(() => {
    return () => {
      texture?.dispose();
    };
  }, [texture]);

  useFrame((_, delta) => {
    if (!group.current) return;
    const amount = look.current.clouds;
    group.current.visible = amount > 0.06;
    if (!reduce) group.current.rotation.y += delta * 0.0016;
    const opacity = 0.1 + amount * 0.32;
    for (const mat of mats.current) mat.opacity = opacity;
  });

  if (!texture) return null;

  const patches = [
    { pos: [-90, 102, -228] as const, rot: 0.18, scale: [56, 16, 1] as const },
    { pos: [-18, 110, -246] as const, rot: -0.12, scale: [64, 14, 1] as const },
    { pos: [52, 96, -232] as const, rot: 0.08, scale: [48, 13, 1] as const },
    { pos: [-132, 94, -198] as const, rot: 0.32, scale: [44, 12, 1] as const },
  ];

  return (
    <group ref={group}>
      {patches.map((patch, index) => (
        <mesh
          key={index}
          position={patch.pos}
          rotation={[-0.12, patch.rot, 0]}
          scale={patch.scale}
          renderOrder={-8}
          raycast={() => {}}
        >
          <planeGeometry args={[1, 1]} />
          <meshBasicMaterial
            ref={(el) => {
              if (el) mats.current[index] = el;
            }}
            map={texture}
            transparent
            opacity={0.16}
            depthWrite={false}
            fog={false}
            color="#9aafc2"
            side={THREE.DoubleSide}
          />
        </mesh>
      ))}
    </group>
  );
}

export function NightSky({
  condition,
  moon,
  look,
}: {
  condition: WeatherCondition;
  moon: MoonState;
  look: MutableRefObject<WeatherLook>;
}) {
  const stars = starVisibility(condition);
  const moonAmt = moonVisibility(condition, moon.fraction);
  const lightStrength = moon.visible ? 0.05 + moonAmt * 0.06 : 0.03;
  return (
    <>
      <Stars opacity={stars} />
      <Moon moon={moon} intensity={moonAmt} />
      <VeilClouds look={look} />
      {moon.visible ? (
        <directionalLight color="#d5e3f2" intensity={lightStrength} position={moon.position} castShadow={false} />
      ) : (
        <directionalLight color="#c9d7e6" intensity={0.032} position={[18, 52, -28]} castShadow={false} />
      )}
    </>
  );
}
