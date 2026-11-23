import * as THREE from "three";

const INNER = 92;
const NEAR_END = 200;
const FAR_START = 206;
const FAR_END = 318;

function hash2(ix: number, iz: number) {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

function valueNoise(x: number, z: number) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm(x: number, z: number, octaves: number) {
  let sum = 0;
  let amp = 0.52;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i += 1) {
    sum += (valueNoise(x * freq, z * freq) * 2 - 1) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.07;
  }
  return sum / norm;
}

function smoothstep(edge0: number, edge1: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function mountainHeight(x: number, z: number) {
  const r = Math.hypot(x, z);
  const rise = smoothstep(INNER, INNER + 38, r);
  const fall = 1 - smoothstep(FAR_END - 36, FAR_END + 8, r);
  if (rise <= 0 || fall <= 0) return 0;

  const wx = x + fbm(x * 0.008, z * 0.008, 3) * 26;
  const wz = z + fbm(x * 0.008 + 17.2, z * 0.008 - 9.4, 3) * 24;
  const ranges = fbm(wx * 0.011, wz * 0.013, 5);
  const ridges = 1 - Math.abs(fbm(wx * 0.019 + 40, wz * 0.016, 4));
  const detail = fbm(wx * 0.046, wz * 0.05, 4);
  const lumps = fbm(wx * 0.027 + 8, wz * 0.023, 3);
  const shape = Math.pow(Math.max(0, 0.42 + ranges * 0.5 + ridges * 0.22), 1.18);
  const peak = 9 + shape * 26 + lumps * 7 + detail * 4.2;
  return rise * fall * peak;
}

function paintForest(ctx: CanvasRenderingContext2D, size: number) {
  ctx.fillStyle = "#3a4d38";
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 220; i += 1) {
    const x = (valueNoise(i * 0.37, 2.1) * size) % size;
    const y = (valueNoise(i * 0.51, 8.4) * size) % size;
    const r = 18 + valueNoise(i * 0.2, 3.3) * 54;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    const tone = valueNoise(i * 0.11, 5.6);
    const color =
      tone > 0.72
        ? "rgba(90, 96, 78, 0.55)"
        : tone > 0.45
          ? "rgba(46, 72, 48, 0.5)"
          : tone > 0.22
            ? "rgba(62, 84, 52, 0.42)"
            : "rgba(78, 68, 48, 0.28)";
    g.addColorStop(0, color);
    g.addColorStop(1, "rgba(40, 52, 38, 0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * (0.7 + valueNoise(i, 1.2) * 0.4), tone * 2.1, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < size * 8; i += 1) {
    const x = valueNoise(i * 0.07, 11) * size;
    const y = valueNoise(i * 0.09, 19) * size;
    const t = valueNoise(i * 0.03, 4);
    ctx.fillStyle =
      t > 0.8 ? "rgba(112, 108, 90, 0.35)" : t > 0.55 ? "rgba(38, 58, 40, 0.4)" : "rgba(70, 86, 58, 0.28)";
    ctx.fillRect(x, y, 1 + t * 2, 1 + t * 2);
  }
}

export function makeForestTexture() {
  const size = 1024;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) paintForest(ctx, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  return texture;
}

type LayerSpec = {
  size: number;
  segments: number;
  inner: number;
  outer: number;
  haze: number;
  amp: number;
};

function punchAnnulus(geometry: THREE.BufferGeometry, inner: number, outer: number) {
  const pos = geometry.attributes.position;
  const idx = geometry.getIndex();
  if (!idx) return;
  const kept: number[] = [];
  const radius = (i: number) => Math.hypot(pos.getX(i), pos.getZ(i));
  for (let t = 0; t < idx.count; t += 3) {
    const a = idx.getX(t);
    const b = idx.getX(t + 1);
    const c = idx.getX(t + 2);
    const ra = radius(a);
    const rb = radius(b);
    const rc = radius(c);
    if (Math.min(ra, rb, rc) < inner) continue;
    if (Math.max(ra, rb, rc) > outer) continue;
    kept.push(a, b, c);
  }
  geometry.setIndex(kept);
}

function buildLayer(spec: LayerSpec) {
  const geometry = new THREE.PlaneGeometry(spec.size, spec.size, spec.segments, spec.segments);
  geometry.rotateX(-Math.PI / 2);
  const pos = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  const colors = new Float32Array(pos.count * 3);
  const forest = new THREE.Color("#3f5640");
  const rock = new THREE.Color("#6a6758");
  const soil = new THREE.Color("#6b5d45");
  const haze = new THREE.Color("#9aabb8");
  const color = new THREE.Color();

  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    let y = mountainHeight(x, z) * spec.amp;
    if (r < spec.inner) y *= smoothstep(spec.inner - 18, spec.inner, r);
    if (r > spec.outer) y *= 1 - smoothstep(spec.outer, spec.outer + 22, r);
    pos.setY(i, y);
    uv.setXY(i, x / spec.size + 0.5, z / spec.size + 0.5);
  }
  geometry.computeVertexNormals();
  const nrm = geometry.attributes.normal;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    const slope = 1 - Math.max(0, nrm.getY(i));
    color.copy(forest);
    color.lerp(rock, smoothstep(0.22, 0.58, slope));
    if (y < 7) color.lerp(soil, 0.18);
    color.lerp(haze, spec.haze * smoothstep(120, 300, r));
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  punchAnnulus(geometry, spec.inner + 2, spec.outer + (spec.inner >= FAR_START ? 16 : 2));
  geometry.computeVertexNormals();
  return geometry;
}

export function makeMountainLayers() {
  return {
    near: buildLayer({ size: 560, segments: 84, inner: INNER, outer: NEAR_END, haze: 0.16, amp: 1 }),
    far: buildLayer({ size: 720, segments: 52, inner: FAR_START, outer: FAR_END, haze: 0.42, amp: 0.92 }),
  };
}

