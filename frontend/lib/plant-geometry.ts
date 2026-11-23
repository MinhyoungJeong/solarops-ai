import {
  PANEL_LAYOUT_BINDS,
  layoutId,
  type ArrayId,
  type SiteId,
} from "@/lib/site-layout";

export const PANEL_W = 1.68;
export const PANEL_D = 1.02;
export const PANEL_THICK = 0.045;
export const PANEL_GAP = 0.08;
export const ROW_PITCH = 5.6;
export const POST_H = 0.72;

export type Vec3 = { x: number; y: number; z: number };

export type LayoutModule = {
  layoutId: string;
  array: ArrayId;
  row: number;
  col: number;
  position: Vec3;
  yaw: number;
  tilt: number;
  scenarioId?: string;
};

export type GroundPatch = {
  x: number;
  z: number;
  w: number;
  d: number;
  yaw: number;
  kind: "road" | "gravel" | "dirt" | "concrete";
};

export type PropBox = {
  x: number;
  z: number;
  y?: number;
  w: number;
  h: number;
  d: number;
  yaw: number;
  color: string;
};

export type TreeSpec = { x: number; z: number; scale: number; variant: number };

export type PlantModel = {
  siteId: SiteId;
  cells: LayoutModule[];
  flagged: LayoutModule[];
  racks: PropBox[];
  posts: PropBox[];
  patches: GroundPatch[];
  buildings: PropBox[];
  inverters: PropBox[];
  fences: PropBox[];
  trees: TreeSpec[];
  home: { position: [number, number, number]; target: [number, number, number] };
  extent: { minX: number; maxX: number; minZ: number; maxZ: number };
};

type ArraySpec = {
  id: ArrayId;
  originX: number;
  originZ: number;
  rows: number;
  cols: number;
  yaw: number;
  tilt: number;
};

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

function rotY(x: number, z: number, yaw: number) {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return { x: x * c + z * s, z: -x * s + z * c };
}

function specsFor(siteId: SiteId): {
  arrays: ArraySpec[];
  patches: GroundPatch[];
  buildings: PropBox[];
  inverters: PropBox[];
  trees: { count: number; seed: number; ring: number };
  home: PlantModel["home"];
} {
  if (siteId === "daejeon-b") {
    return {
      arrays: [
        { id: "A", originX: -38, originZ: -18, rows: 16, cols: 18, yaw: 0.22, tilt: 0.48 },
        { id: "B", originX: 14, originZ: -8, rows: 11, cols: 22, yaw: -0.38, tilt: 0.4 },
        { id: "C", originX: -22, originZ: 26, rows: 14, cols: 16, yaw: 0.62, tilt: 0.55 },
      ],
      patches: [
        { x: -8, z: 6, w: 8, d: 92, yaw: 0.18, kind: "road" },
        { x: 8, z: -22, w: 7, d: 48, yaw: -0.42, kind: "road" },
        { x: 28, z: 18, w: 6.5, d: 40, yaw: 0.7, kind: "dirt" },
        { x: 42, z: -6, w: 16, d: 12, yaw: 0.1, kind: "concrete" },
      ],
      buildings: [
        { x: 46, z: -8, w: 9, h: 3.4, d: 7, yaw: 0.1, color: "#cfc6b8" },
        { x: 50, z: 2, w: 4.5, h: 2.4, d: 4.5, yaw: 0.1, color: "#b9b3a6" },
      ],
      inverters: [
        { x: -6, z: -20, w: 1.6, h: 1.5, d: 0.9, yaw: 0.22, color: "#4b5563" },
        { x: 22, z: 4, w: 1.6, h: 1.5, d: 0.9, yaw: -0.38, color: "#4b5563" },
      ],
      trees: { count: 70, seed: 42, ring: 78 },
      home: { position: [52, 64, 74], target: [-2, 0, 6] },
    };
  }

  if (siteId === "daejeon-c") {
    return {
      arrays: [
        { id: "A", originX: -46, originZ: -16, rows: 18, cols: 16, yaw: 0, tilt: 0.42 },
        { id: "B", originX: 36, originZ: 10, rows: 16, cols: 18, yaw: Math.PI, tilt: 0.58 },
        { id: "C", originX: -6, originZ: 34, rows: 10, cols: 22, yaw: 1.18, tilt: 0.34 },
      ],
      patches: [
        { x: -6, z: 8, w: 7.5, d: 110, yaw: 0, kind: "road" },
        { x: 8, z: 8, w: 88, d: 7.2, yaw: 0, kind: "road" },
        { x: 18, z: -28, w: 22, d: 16, yaw: 0, kind: "concrete" },
        { x: -48, z: 28, w: 14, d: 10, yaw: 0.2, kind: "gravel" },
      ],
      buildings: [
        { x: 16, z: -30, w: 12, h: 4.2, d: 9, yaw: 0, color: "#d7d0c4" },
        { x: 28, z: -26, w: 6, h: 2.8, d: 5.5, yaw: 0, color: "#c4bdb0" },
        { x: -50, z: 30, w: 7, h: 3.1, d: 6, yaw: 0.2, color: "#cfc8bb" },
        { x: 8, z: -22, w: 3.2, h: 2.2, d: 3.2, yaw: 0, color: "#8b9098" },
      ],
      inverters: [
        { x: -20, z: -18, w: 1.8, h: 1.6, d: 1, yaw: 0, color: "#4b5563" },
        { x: 18, z: 8, w: 1.8, h: 1.6, d: 1, yaw: Math.PI, color: "#4b5563" },
        { x: 4, z: 24, w: 1.8, h: 1.6, d: 1, yaw: 1.18, color: "#4b5563" },
        { x: 10, z: -18, w: 2.4, h: 1.8, d: 1.4, yaw: 0, color: "#374151" },
      ],
      trees: { count: 36, seed: 91, ring: 86 },
      home: { position: [58, 70, 72], target: [-4, 0, 8] },
    };
  }

  return {
    arrays: [
      { id: "A", originX: -48, originZ: -32, rows: 18, cols: 22, yaw: 0, tilt: 0.5 },
      { id: "B", originX: 8, originZ: -32, rows: 18, cols: 24, yaw: 0, tilt: 0.5 },
      { id: "C", originX: -48, originZ: 28, rows: 16, cols: 22, yaw: 0, tilt: 0.5 },
    ],
    patches: [
      { x: -2, z: 4, w: 8.5, d: 118, yaw: 0, kind: "road" },
      { x: 4, z: 10, w: 108, d: 7.5, yaw: 0, kind: "road" },
      { x: 58, z: -8, w: 22, d: 18, yaw: 0, kind: "concrete" },
      { x: 58, z: 12, w: 16, d: 10, yaw: 0, kind: "gravel" },
    ],
    buildings: [
      { x: 60, z: -10, w: 14, h: 4.6, d: 10, yaw: 0, color: "#d9d2c5" },
      { x: 68, z: 4, w: 6, h: 3.2, d: 6, yaw: 0, color: "#c5bfb3" },
    ],
    inverters: [
      { x: -24, z: -34, w: 1.8, h: 1.55, d: 1, yaw: 0, color: "#4b5563" },
      { x: 20, z: -34, w: 1.8, h: 1.55, d: 1, yaw: 0, color: "#4b5563" },
      { x: -24, z: 26, w: 1.8, h: 1.55, d: 1, yaw: 0, color: "#4b5563" },
    ],
    trees: { count: 28, seed: 7, ring: 92 },
    home: { position: [62, 72, 78], target: [-4, 0, 2] },
  };
}

function placeArray(spec: ArraySpec, bindMap: Map<string, string>) {
  const cells: LayoutModule[] = [];
  const racks: PropBox[] = [];
  const posts: PropBox[] = [];
  const rowLen = spec.cols * (PANEL_W + PANEL_GAP) - PANEL_GAP;

  for (let row = 1; row <= spec.rows; row += 1) {
    const lz = (row - 1) * ROW_PITCH;
    const mid = rotY(rowLen / 2, lz, spec.yaw);
    racks.push({
      x: spec.originX + mid.x,
      z: spec.originZ + mid.z,
      y: POST_H * 0.42,
      w: rowLen + 0.4,
      h: 0.08,
      d: 0.16,
      yaw: spec.yaw,
      color: "#6b7280",
    });
    const left = rotY(-0.2, lz, spec.yaw);
    const right = rotY(rowLen + 0.2, lz, spec.yaw);
    for (const end of [left, right]) {
      posts.push({
        x: spec.originX + end.x,
        z: spec.originZ + end.z,
        y: POST_H / 2,
        w: 0.09,
        h: POST_H,
        d: 0.09,
        yaw: spec.yaw,
        color: "#4b5563",
      });
    }

    for (let col = 1; col <= spec.cols; col += 1) {
      const lx = (col - 1) * (PANEL_W + PANEL_GAP) + PANEL_W / 2;
      const local = rotY(lx, lz, spec.yaw);
      const lift = POST_H + Math.sin(spec.tilt) * (PANEL_D * 0.28);
      cells.push({
        layoutId: layoutId(spec.id, row, col),
        array: spec.id,
        row,
        col,
        position: {
          x: spec.originX + local.x,
          y: lift,
          z: spec.originZ + local.z,
        },
        yaw: spec.yaw,
        tilt: spec.tilt,
        scenarioId: bindMap.get(`${spec.id}:${row}:${col}`),
      });
    }
  }
  return { cells, racks, posts };
}

function fenceRing(minX: number, maxX: number, minZ: number, maxZ: number): PropBox[] {
  const pad = 10;
  const x0 = minX - pad;
  const x1 = maxX + pad;
  const z0 = minZ - pad;
  const z1 = maxZ + pad;
  const h = 1.35;
  const t = 0.08;
  return [
    { x: (x0 + x1) / 2, z: z0, w: x1 - x0, h, d: t, yaw: 0, color: "#9aa3ad" },
    { x: (x0 + x1) / 2, z: z1, w: x1 - x0, h, d: t, yaw: 0, color: "#9aa3ad" },
    { x: x0, z: (z0 + z1) / 2, w: t, h, d: z1 - z0, yaw: 0, color: "#9aa3ad" },
    { x: x1, z: (z0 + z1) / 2, w: t, h, d: z1 - z0, yaw: 0, color: "#9aa3ad" },
  ];
}

function scatterTrees(
  siteId: SiteId,
  count: number,
  seed: number,
  ring: number,
  occupied: LayoutModule[],
) {
  const rand = mulberry32(seed);
  const trees: TreeSpec[] = [];
  for (let i = 0; i < count; i += 1) {
    const ang = rand() * Math.PI * 2;
    const rad = ring * (0.55 + rand() * 0.5);
    let x = Math.cos(ang) * rad;
    let z = Math.sin(ang) * rad;
    if (siteId === "daejeon-b") {
      x += (rand() - 0.5) * 40;
      z += (rand() - 0.5) * 36;
    }
    const hitsPanel = occupied.some((cell) => {
      const dx = cell.position.x - x;
      const dz = cell.position.z - z;
      return dx * dx + dz * dz < 16;
    });
    if (hitsPanel) continue;
    trees.push({ x, z, scale: 0.75 + rand() * 0.7, variant: Math.floor(rand() * 3) });
  }
  return trees;
}

const cache = new Map<SiteId, PlantModel>();

export function getPlant(siteId: SiteId): PlantModel {
  const hit = cache.get(siteId);
  if (hit) return hit;

  const spec = specsFor(siteId);
  const bindMap = new Map(
    PANEL_LAYOUT_BINDS[siteId].map((item) => [`${item.array}:${item.row}:${item.col}`, item.scenarioId]),
  );
  const cells: LayoutModule[] = [];
  const racks: PropBox[] = [];
  const posts: PropBox[] = [];
  for (const array of spec.arrays) {
    const placed = placeArray(array, bindMap);
    cells.push(...placed.cells);
    racks.push(...placed.racks);
    posts.push(...placed.posts);
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const cell of cells) {
    minX = Math.min(minX, cell.position.x);
    maxX = Math.max(maxX, cell.position.x);
    minZ = Math.min(minZ, cell.position.z);
    maxZ = Math.max(maxZ, cell.position.z);
  }

  const plant: PlantModel = {
    siteId,
    cells,
    flagged: cells.filter((item) => item.scenarioId),
    racks,
    posts,
    patches: spec.patches,
    buildings: spec.buildings,
    inverters: spec.inverters,
    fences: fenceRing(minX, maxX, minZ, maxZ),
    trees: scatterTrees(siteId, spec.trees.count, spec.trees.seed, spec.trees.ring, cells),
    home: spec.home,
    extent: { minX, maxX, minZ, maxZ },
  };
  cache.set(siteId, plant);
  return plant;
}

export function cellForScenario(siteId: SiteId, scenarioId: string) {
  return getPlant(siteId).flagged.find((item) => item.scenarioId === scenarioId);
}
