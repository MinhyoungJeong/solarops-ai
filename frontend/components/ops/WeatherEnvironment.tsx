"use client";

import { useLayoutEffect, useMemo, useRef, type MutableRefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { DayPeriod, MoonState } from "@/lib/solar";
import type { WeatherCondition } from "@/lib/weather-types";
import { composeLook, type WeatherLook } from "@/lib/weather-look";
import { NightSky } from "@/components/ops/NightSky";

function prefersReducedMotion() {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function lowPower() {
  if (typeof navigator === "undefined") return false;
  return (navigator.hardwareConcurrency ?? 8) <= 4;
}

function lerpLook(from: WeatherLook, to: WeatherLook, t: number): WeatherLook {
  const c = (a: string, b: string) =>
    `#${new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString()}`;
  const n = (a: number, b: number) => a + (b - a) * t;
  const sun: [number, number, number] = [
    n(from.sun[0], to.sun[0]),
    n(from.sun[1], to.sun[1]),
    n(from.sun[2], to.sun[2]),
  ];
  return {
    sky: c(from.sky, to.sky),
    skyTop: c(from.skyTop, to.skyTop),
    skyMid: c(from.skyMid, to.skyMid),
    skyHorizon: c(from.skyHorizon, to.skyHorizon),
    fog: c(from.fog, to.fog),
    fogNear: n(from.fogNear, to.fogNear),
    fogFar: n(from.fogFar, to.fogFar),
    hemiSky: c(from.hemiSky, to.hemiSky),
    hemiGround: c(from.hemiGround, to.hemiGround),
    hemi: n(from.hemi, to.hemi),
    dir: n(from.dir, to.dir),
    ambient: n(from.ambient, to.ambient),
    sun,
    wet: n(from.wet, to.wet),
    precip: t > 0.5 ? to.precip : from.precip,
    clouds: n(from.clouds, to.clouds),
    cloudColor: c(from.cloudColor, to.cloudColor),
    groundDark: n(from.groundDark, to.groundDark),
    hillNear: c(from.hillNear, to.hillNear),
    hillFar: c(from.hillFar, to.hillFar),
  };
}

const skyVert = /* glsl */ `
  varying vec3 vPos;
  void main() {
    vPos = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const skyFrag = /* glsl */ `
  varying vec3 vPos;
  uniform vec3 uZenith;
  uniform vec3 uMid;
  uniform vec3 uHorizon;
  void main() {
    float h = normalize(vPos).y;
    vec3 col = mix(uHorizon, uMid, smoothstep(-0.04, 0.22, h));
    col = mix(col, uZenith, smoothstep(0.16, 0.82, h));
    gl_FragColor = vec4(col, 1.0);
  }
`;

function SkyDome({ look }: { look: MutableRefObject<WeatherLook> }) {
  const mat = useRef<THREE.ShaderMaterial>(null);
  const uniforms = useMemo(
    () => ({
      uZenith: { value: new THREE.Color(look.current.skyTop) },
      uMid: { value: new THREE.Color(look.current.skyMid) },
      uHorizon: { value: new THREE.Color(look.current.skyHorizon) },
    }),
    [look],
  );
  useFrame(() => {
    if (!mat.current) return;
    uniforms.uZenith.value.set(look.current.skyTop);
    uniforms.uMid.value.set(look.current.skyMid);
    uniforms.uHorizon.value.set(look.current.skyHorizon);
  });
  return (
    <mesh scale={[-1, 1, 1]} renderOrder={-20} frustumCulled={false} raycast={() => {}}>
      <sphereGeometry args={[380, 24, 16]} />
      <shaderMaterial
        ref={mat}
        vertexShader={skyVert}
        fragmentShader={skyFrag}
        uniforms={uniforms}
        side={THREE.BackSide}
        depthWrite={false}
      />
    </mesh>
  );
}

function CloudLayer({ look }: { look: MutableRefObject<WeatherLook> }) {
  const group = useRef<THREE.Group>(null);
  const mats = useRef<THREE.MeshStandardMaterial[]>([]);
  const reduce = prefersReducedMotion();
  useFrame((_, delta) => {
    if (!group.current) return;
    if (!reduce) group.current.rotation.y += delta * 0.003;
    const amount = look.current.clouds;
    group.current.visible = amount > 0.04;
    for (const mat of mats.current) {
      mat.color.set(look.current.cloudColor);
      mat.opacity = 0.14 + amount * 0.3;
    }
  });
  return (
    <group ref={group} position={[0, 92, 0]}>
      {Array.from({ length: 8 }, (_, index) => {
        const ang = (index / 8) * Math.PI * 2 + 0.2;
        const rad = 132 + (index % 3) * 18;
        const x = Math.cos(ang) * rad;
        const z = Math.sin(ang) * rad;
        const s = 10 + (index % 3) * 3;
        return (
          <mesh key={index} position={[x, (index % 3) * 3.2, z]} renderOrder={-6} raycast={() => {}}>
            <sphereGeometry args={[s, 16, 12]} />
            <meshStandardMaterial
              ref={(el) => {
                if (el) mats.current[index] = el;
              }}
              color="#2a3648"
              transparent
              opacity={0.2}
              depthWrite={false}
            />
          </mesh>
        );
      })}
    </group>
  );
}

function Precipitation({ kind, count }: { kind: "rain" | "snow"; count: number }) {
  const points = useRef<THREE.Points>(null);
  const velocities = useMemo(() => {
    const data = new Float32Array(count);
    for (let i = 0; i < count; i += 1) data[i] = kind === "rain" ? 18 + Math.random() * 14 : 2.2 + Math.random() * 1.6;
    return data;
  }, [count, kind]);
  const positions = useMemo(() => {
    const data = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      data[i * 3] = (Math.random() - 0.5) * 90;
      data[i * 3 + 1] = 4 + Math.random() * 42;
      data[i * 3 + 2] = (Math.random() - 0.5) * 90;
    }
    return data;
  }, [count]);
  const geometry = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    return geo;
  }, [positions]);

  useFrame((_, delta) => {
    const attr = points.current?.geometry.getAttribute("position");
    if (!attr) return;
    const arr = attr.array as Float32Array;
    const fall = kind === "rain" ? 1 : 0.45;
    for (let i = 0; i < count; i += 1) {
      arr[i * 3 + 1] -= velocities[i] * delta * fall;
      if (kind === "rain") arr[i * 3] += delta * 1.4;
      if (arr[i * 3 + 1] < 0.2) {
        arr[i * 3] = (Math.random() - 0.5) * 90;
        arr[i * 3 + 1] = 28 + Math.random() * 18;
        arr[i * 3 + 2] = (Math.random() - 0.5) * 90;
      }
    }
    attr.needsUpdate = true;
  });

  return (
    <points ref={points} geometry={geometry} frustumCulled={false} raycast={() => {}}>
      <pointsMaterial
        color={kind === "rain" ? "#8ea0b4" : "#dce6f0"}
        size={kind === "rain" ? 0.18 : 0.42}
        transparent
        opacity={kind === "rain" ? 0.45 : 0.8}
        depthWrite={false}
        sizeAttenuation
      />
    </points>
  );
}

export function WeatherEnvironment({
  condition,
  period,
  sun,
  moon,
}: {
  condition: WeatherCondition;
  period: DayPeriod;
  sun: [number, number, number];
  moon: MoonState;
}) {
  const scene = useThree((state) => state.scene);
  const displayed = useRef<WeatherLook>(composeLook(condition, period, sun));
  const bgColor = useRef(new THREE.Color(displayed.current.skyTop));
  const fog = useRef(new THREE.Fog(displayed.current.fog, displayed.current.fogNear, displayed.current.fogFar));
  const hemi = useRef<THREE.HemisphereLight>(null);
  const dir = useRef<THREE.DirectionalLight>(null);
  const amb = useRef<THREE.AmbientLight>(null);
  const reduce = prefersReducedMotion();
  const modest = lowPower();

  useLayoutEffect(() => {
    scene.background = bgColor.current;
    scene.fog = fog.current;
    return () => {
      scene.background = null;
      scene.fog = null;
    };
  }, [scene]);

  useFrame((_, delta) => {
    const target = composeLook(condition, period, sun);
    const t = 1 - Math.exp(-delta / (reduce ? 0.25 : 3.1));
    const look = lerpLook(displayed.current, target, t);
    displayed.current = look;
    bgColor.current.set(look.skyTop);
    fog.current.color.set(look.fog);
    fog.current.near = look.fogNear;
    fog.current.far = look.fogFar;
    scene.background = bgColor.current;
    scene.fog = fog.current;
    if (hemi.current) {
      hemi.current.color.set(look.hemiSky);
      hemi.current.groundColor.set(look.hemiGround);
      hemi.current.intensity = look.hemi;
    }
    if (dir.current) {
      dir.current.intensity = look.dir;
      dir.current.position.set(...look.sun);
      dir.current.color.set(period === "NIGHT" ? "#8ea6bf" : "#fff6ea");
      dir.current.castShadow = !modest && look.dir > 0.2;
    }
    if (amb.current) amb.current.intensity = look.ambient;
  });

  const precipCount = modest ? 180 : reduce ? 0 : 420;
  const precip = composeLook(condition, period, sun).precip;

  return (
    <>
      <SkyDome look={displayed} />
      <hemisphereLight ref={hemi} args={[displayed.current.hemiSky, displayed.current.hemiGround, displayed.current.hemi]} />
      <directionalLight
        ref={dir}
        position={displayed.current.sun}
        intensity={displayed.current.dir}
        castShadow={!modest && period !== "NIGHT"}
        shadow-mapSize={modest ? [512, 512] : [1024, 1024]}
        shadow-bias={-0.0002}
        shadow-normalBias={0.045}
        shadow-camera-near={10}
        shadow-camera-far={160}
        shadow-camera-left={-70}
        shadow-camera-right={70}
        shadow-camera-top={70}
        shadow-camera-bottom={-70}
      />
      <ambientLight ref={amb} intensity={displayed.current.ambient} />
      {period === "NIGHT" ? (
        <NightSky condition={condition} moon={moon} look={displayed} />
      ) : (
        <CloudLayer look={displayed} />
      )}
      {precip !== "none" && precipCount > 0 ? (
        <Precipitation kind={precip} count={precipCount} />
      ) : null}
    </>
  );
}
