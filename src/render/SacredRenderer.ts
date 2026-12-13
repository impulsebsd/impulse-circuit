// ============================================================================
// Impulse Circuit — High-resolution sacred-geometry renderer
// Draws the 400×240 world into a devicePixelRatio-aware framebuffer with
// vector traces: Metatron's Cube, Platonic solids, and energy flowing along
// circuitry. Palette is electric teal, magenta, and black glass.
// Simulation coordinates are unchanged; only the presentation is redrawn.
// ============================================================================

import {
  ENGINE_CONSTANTS,
  TileType,
  type InputModality,
  type Palette6,
  type RenderSettings,
  type RenderSnapshot,
  type ScaleMode,
  type SimEvent,
  type SimState,
  type StageDefinition,
} from '../contracts/index';
import type { AtlasRect, GameRenderer, StageRenderMeta } from './Canvas2DFallback';
import { ParticlePool } from './ParticlePool';

const VIEW_W = ENGINE_CONSTANTS.GAME_WIDTH;
const VIEW_H = ENGINE_CONSTANTS.GAME_HEIGHT;
const TILE = ENGINE_CONSTANTS.TILE_SIZE;

let presentationLite = false;

const TEAL = '#14f1d9';
const TEAL_DEEP = '#0a6e66';
const MAG = '#ff2bd6';
const INK = '#05060a';
const GLASS_EDGE = 'rgba(20, 241, 217, 0.55)';

const PHI = (1 + Math.sqrt(5)) / 2;

type V3 = readonly [number, number, number];
type Edge = readonly [number, number];

interface SolidDef {
  readonly name: string;
  readonly verts: readonly V3[];
  readonly edges: readonly Edge[];
}

function dist3(a: V3, b: V3): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function linkEdges(verts: readonly V3[]): Edge[] {
  let min = Infinity;
  for (let i = 0; i < verts.length; i++) {
    for (let j = i + 1; j < verts.length; j++) {
      const d = dist3(verts[i], verts[j]);
      if (d > 0.05 && d < min) min = d;
    }
  }
  const edges: Edge[] = [];
  for (let i = 0; i < verts.length; i++) {
    for (let j = i + 1; j < verts.length; j++) {
      if (Math.abs(dist3(verts[i], verts[j]) - min) < 0.12) edges.push([i, j]);
    }
  }
  return edges;
}

function cubeVerts(): V3[] {
  const out: V3[] = [];
  for (const x of [-1, 1]) {
    for (const y of [-1, 1]) {
      for (const z of [-1, 1]) out.push([x, y, z]);
    }
  }
  return out;
}

function dodecaVerts(): V3[] {
  const inv = 1 / PHI;
  const out: V3[] = cubeVerts();
  const cycles: Array<(a: number, b: number, c: number) => V3> = [
    (a, b, c) => [a, b, c],
    (a, b, c) => [c, a, b],
    (a, b, c) => [b, c, a],
  ];
  for (const map of cycles) {
    for (const y of [-inv, inv]) {
      for (const z of [-PHI, PHI]) out.push(map(0, y, z));
    }
  }
  return out;
}

function icosaVerts(): V3[] {
  const out: V3[] = [];
  for (const y of [-1, 1]) for (const z of [-PHI, PHI]) out.push([0, y, z]);
  for (const z of [-1, 1]) for (const x of [-PHI, PHI]) out.push([x, 0, z]);
  for (const x of [-1, 1]) for (const y of [-PHI, PHI]) out.push([x, y, 0]);
  return out;
}

function makeSolid(name: string, verts: readonly V3[]): SolidDef {
  return { name, verts, edges: linkEdges(verts) };
}

const TETRA = makeSolid('tetra', [
  [1, 1, 1],
  [1, -1, -1],
  [-1, 1, -1],
  [-1, -1, 1],
]);
const CUBE = makeSolid('cube', cubeVerts());
const OCTA = makeSolid('octa', [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
]);
const ICOSA = makeSolid('icosa', icosaVerts());
const DODECA = makeSolid('dodeca', dodecaVerts());
function lerp(a: number, b: number, t: number): number {
  if (Math.abs(b - a) > 48) return b;
  return a + (b - a) * t;
}

function project(
  v: V3,
  rotY: number,
  rotX: number,
  scale: number,
  cx: number,
  cy: number,
): readonly [number, number, number] {
  const cyaw = Math.cos(rotY);
  const syaw = Math.sin(rotY);
  const cxr = Math.cos(rotX);
  const sxr = Math.sin(rotX);
  const x1 = v[0] * cyaw - v[2] * syaw;
  const z1 = v[0] * syaw + v[2] * cyaw;
  const y2 = v[1] * cxr - z1 * sxr;
  const z2 = v[1] * sxr + z1 * cxr;
  const persp = 3.1 / (3.1 + z2);
  return [cx + x1 * scale * persp, cy + y2 * scale * persp, z2];
}

function drawSolid(
  ctx: CanvasRenderingContext2D,
  solid: SolidDef,
  cx: number,
  cy: number,
  scale: number,
  rot: number,
  color: string,
  nodeColor: string,
  dash: boolean,
  glow: boolean,
): void {
  const pts = solid.verts.map((v) => project(v, rot, rot * 0.62, scale, cx, cy));
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (glow && !presentationLite) {
    ctx.shadowColor = color;
    ctx.shadowBlur = 14;
  }
  if (dash) {
    ctx.setLineDash([2.4, 3.2]);
    ctx.lineDashOffset = -rot * 8;
  }
  for (let i = 0; i < solid.edges.length; i++) {
    const [a, b] = solid.edges[i];
    const pa = pts[a];
    const pb = pts[b];
    const light = 0.4 + 0.6 * Math.max(0, Math.min(1, (pa[2] + pb[2] + 2.2) / 4.4));
    ctx.globalAlpha = light;
    ctx.strokeStyle = color;
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(pa[0], pa[1]);
    ctx.lineTo(pb[0], pb[1]);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.shadowBlur = 0;
  ctx.globalAlpha = 1;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    ctx.beginPath();
    ctx.arc(p[0], p[1], 1.15, 0, Math.PI * 2);
    ctx.fillStyle = nodeColor;
    ctx.fill();
  }
  ctx.restore();
}

function metatronPoints(cx: number, cy: number, radius: number, spin: number): Array<[number, number]> {
  const pts: Array<[number, number]> = [[cx, cy]];
  const c = Math.cos(spin);
  const s = Math.sin(spin);
  const push = (x: number, y: number): void => {
    pts.push([cx + x * c - y * s, cy + x * s + y * c]);
  };
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i;
    push(Math.cos(a) * radius, Math.sin(a) * radius);
  }
  const outer = radius * Math.sqrt(3);
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i + Math.PI / 6;
    push(Math.cos(a) * outer, Math.sin(a) * outer);
  }
  return pts;
}

function drawMetatron(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  spin: number,
  dashOffset: number,
  alpha: number,
): void {
  const pts = metatronPoints(cx, cy, radius, spin);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.lineWidth = 0.45;
  ctx.strokeStyle = TEAL;
  ctx.setLineDash([4, 7]);
  ctx.lineDashOffset = -dashOffset;
  ctx.beginPath();
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) {
      ctx.moveTo(pts[i][0], pts[i][1]);
      ctx.lineTo(pts[j][0], pts[j][1]);
    }
  }
  ctx.stroke();
  ctx.setLineDash([]);
  if (!presentationLite) {
    ctx.strokeStyle = 'rgba(255, 43, 214, 0.28)';
    ctx.lineWidth = 0.35;
    for (let i = 0; i < pts.length; i++) {
      ctx.beginPath();
      ctx.arc(pts[i][0], pts[i][1], radius * 0.96, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.fillStyle = TEAL;
  for (let i = 0; i < pts.length; i++) {
    ctx.beginPath();
    ctx.arc(pts[i][0], pts[i][1], i === 0 ? 1.8 : 1.05, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawHexLattice(
  ctx: CanvasRenderingContext2D,
  camX: number,
  camY: number,
  tick: number,
): void {
  if (presentationLite) {
    ctx.save();
    ctx.strokeStyle = 'rgba(20, 241, 217, 0.14)';
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    for (let y = 16; y < VIEW_H; y += 36) {
      ctx.moveTo(0, y);
      ctx.lineTo(VIEW_W, y);
    }
    ctx.stroke();
    ctx.restore();
    return;
  }
  const size = 26;
  const w = size * 1.5;
  const h = size * Math.sqrt(3);
  const ox = -((camX * 0.18) % w);
  const oy = -((camY * 0.12) % h);
  ctx.save();
  ctx.strokeStyle = 'rgba(20, 241, 217, 0.16)';
  ctx.lineWidth = 0.45;
  ctx.setLineDash([3, 8]);
  ctx.lineDashOffset = -tick * 0.45;
  ctx.beginPath();
  for (let row = -1; row < VIEW_H / h + 2; row++) {
    for (let col = -1; col < VIEW_W / w + 2; col++) {
      const cx = ox + col * w + (row % 2 === 0 ? 0 : w * 0.5);
      const cy = oy + row * h;
      for (let i = 0; i < 6; i++) {
        const a0 = (Math.PI / 3) * i;
        const a1 = (Math.PI / 3) * (i + 1);
        ctx.moveTo(cx + Math.cos(a0) * size * 0.5, cy + Math.sin(a0) * size * 0.5);
        ctx.lineTo(cx + Math.cos(a1) * size * 0.5, cy + Math.sin(a1) * size * 0.5);
      }
    }
  }
  ctx.stroke();
  ctx.restore();
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawBackdrop(
  ctx: CanvasRenderingContext2D,
  camX: number,
  camY: number,
  tick: number,
): void {
  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  const lx = 90 + Math.sin(tick * 0.01) * 24;
  const ly = 70 + Math.cos(tick * 0.013) * 16;
  const g1 = ctx.createRadialGradient(lx, ly, 0, lx, ly, 160);
  g1.addColorStop(0, 'rgba(20, 241, 217, 0.16)');
  g1.addColorStop(1, 'rgba(20, 241, 217, 0)');
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  const mx = 300 + Math.cos(tick * 0.011) * 20;
  const my = 150 + Math.sin(tick * 0.009) * 18;
  const g2 = ctx.createRadialGradient(mx, my, 0, mx, my, 140);
  g2.addColorStop(0, 'rgba(255, 43, 214, 0.12)');
  g2.addColorStop(1, 'rgba(255, 43, 214, 0)');
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  drawHexLattice(ctx, camX, camY, tick);
  drawMetatron(ctx, 210 - camX * 0.03, 108 - camY * 0.02, 78, tick * 0.0012, tick * 0.35, 0.1);
  drawMetatron(ctx, 200 - camX * 0.08, 118 - camY * 0.05, 42, tick * 0.0025, tick * 0.7, 0.2);
  for (let i = 0; i < 5; i++) {
    const towerX = ((i * 96 - camX * 0.22) % (VIEW_W + 80)) - 40;
    ctx.strokeStyle = 'rgba(20, 241, 217, 0.16)';
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(towerX, 40);
    ctx.lineTo(towerX, 170);
    ctx.moveTo(towerX - 8, 70);
    ctx.lineTo(towerX + 8, 70);
    ctx.moveTo(towerX - 6, 110);
    ctx.lineTo(towerX + 6, 110);
    ctx.stroke();
  }
  drawSolid(
    ctx,
    DODECA,
    64 - camX * 0.08,
    48 - camY * 0.05,
    16,
    tick * 0.01,
    'rgba(20, 241, 217, 0.55)',
    MAG,
    true,
    false,
  );
  drawSolid(
    ctx,
    ICOSA,
    340 - camX * 0.1,
    64 - camY * 0.06,
    18,
    -tick * 0.012,
    'rgba(255, 43, 214, 0.45)',
    TEAL,
    true,
    false,
  );
  drawSolid(
    ctx,
    OCTA,
    250 - camX * 0.28,
    150 - camY * 0.18,
    11,
    tick * 0.02,
    'rgba(20, 241, 217, 0.4)',
    MAG,
    true,
    false,
  );
  drawSolid(
    ctx,
    TETRA,
    120 - camX * 0.34,
    90 - camY * 0.22,
    9,
    -tick * 0.025,
    'rgba(255, 43, 214, 0.35)',
    TEAL,
    false,
    false,
  );

  ctx.save();
  ctx.strokeStyle = 'rgba(20, 241, 217, 0.35)';
  ctx.lineWidth = 0.6;
  ctx.setLineDash([6, 10]);
  ctx.lineDashOffset = -tick * 0.8;
  ctx.beginPath();
  ctx.moveTo(0, 188);
  ctx.lineTo(VIEW_W, 188);
  ctx.moveTo(0, 196);
  ctx.lineTo(VIEW_W, 196);
  ctx.stroke();
  ctx.setLineDash([]);
  for (let x = ((-camX * 0.2) % 28) - 28; x < VIEW_W; x += 28) {
    ctx.fillStyle = (Math.floor(x + tick) & 32) !== 0 ? TEAL : MAG;
    ctx.globalAlpha = 0.7;
    ctx.beginPath();
    ctx.arc(x, 192, 1.3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function tileHash(c: number, r: number): number {
  let h = Math.imul(c, 374761393) ^ Math.imul(r, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return h >>> 0;
}

function drawTileInlay(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  hash: number,
): void {
  const motif = hash % 8;
  const ox = ((hash >>> 3) % 5) - 2;
  const oy = ((hash >>> 6) % 5) - 2;
  ctx.save();
  ctx.translate(x + 8 + ox * 0.6, y + 8 + oy * 0.6);
  ctx.strokeStyle = hash % 3 === 0 ? 'rgba(255, 43, 214, 0.55)' : 'rgba(20, 241, 217, 0.62)';
  ctx.fillStyle = ctx.strokeStyle;
  ctx.lineWidth = 0.55;
  ctx.beginPath();
  if (motif === 0) {
    ctx.arc(0, 0, 1.3, 0, Math.PI * 2);
    ctx.fill();
  } else if (motif === 1) {
    ctx.moveTo(-4, 3);
    ctx.lineTo(4, -3);
    ctx.moveTo(1, -3);
    ctx.lineTo(4, -3);
    ctx.lineTo(4, 0);
  } else if (motif === 2) {
    ctx.arc(-1.6, 0, 2.2, 0, Math.PI * 2);
    ctx.moveTo(1.6, 0);
    ctx.arc(1.6, 0, 2.2, 0, Math.PI * 2);
  } else if (motif === 3) {
    ctx.moveTo(-4, -1);
    ctx.lineTo(-4, -4);
    ctx.lineTo(-1, -4);
    ctx.moveTo(4, 1);
    ctx.lineTo(4, 4);
    ctx.lineTo(1, 4);
  } else if (motif === 4) {
    ctx.arc(-2.4, 1.2, 0.7, 0, Math.PI * 2);
    ctx.moveTo(2.2, -1.4);
    ctx.arc(2.2, -1.4, 0.7, 0, Math.PI * 2);
  } else if (motif === 5) {
    ctx.moveTo(0, -3.2);
    ctx.lineTo(2.6, 1.6);
    ctx.lineTo(-2.6, 1.6);
    ctx.closePath();
  } else if (motif === 6) {
    ctx.moveTo(-4, -1.2);
    ctx.lineTo(4, -1.2);
    ctx.moveTo(-4, 1.4);
    ctx.lineTo(3, 1.4);
  } else {
    ctx.moveTo(0, -3);
    ctx.lineTo(2.6, -1.5);
    ctx.lineTo(2.6, 1.5);
    ctx.lineTo(0, 3);
    ctx.lineTo(-2.6, 1.5);
    ctx.lineTo(-2.6, -1.5);
    ctx.closePath();
  }
  ctx.stroke();
  ctx.restore();
}

function drawTiles(ctx: CanvasRenderingContext2D, state: SimState, camX: number, camY: number, tick: number): void {
  const col0 = Math.max(0, Math.floor(camX / TILE) - 1);
  const col1 = Math.min(state.tilesW - 1, Math.ceil((camX + VIEW_W) / TILE) + 1);
  const row0 = Math.max(0, Math.floor(camY / TILE) - 1);
  const row1 = Math.min(state.tilesH - 1, Math.ceil((camY + VIEW_H) / TILE) + 1);

  for (let r = row0; r <= row1; r++) {
    for (let c = col0; c <= col1; c++) {
      const tile = state.tiles[r * state.tilesW + c];
      if (tile === TileType.EMPTY || tile === TileType.CAMERA_BLOCKER) continue;
      const x = c * TILE - camX;
      const y = r * TILE - camY;
      const above = r > 0 ? state.tiles[(r - 1) * state.tilesW + c] : TileType.SOLID;
      const exposed = above === TileType.EMPTY;

      if (tile === TileType.SPIKE) {
        ctx.fillStyle = 'rgba(255, 43, 214, 0.85)';
        ctx.beginPath();
        ctx.moveTo(x + 2, y + 15);
        ctx.lineTo(x + 5, y + 4);
        ctx.lineTo(x + 8, y + 15);
        ctx.moveTo(x + 8, y + 15);
        ctx.lineTo(x + 11, y + 5);
        ctx.lineTo(x + 14, y + 15);
        ctx.fill();
        continue;
      }

      if (tile === TileType.ONE_WAY) {
        ctx.fillStyle = exposed ? TEAL : TEAL_DEEP;
        ctx.fillRect(x, y, TILE, 3);
        ctx.strokeStyle = MAG;
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.moveTo(x + 5, y + 6);
        ctx.lineTo(x + 8, y + 10);
        ctx.lineTo(x + 11, y + 6);
        ctx.stroke();
        continue;
      }

      const hazard = tile === TileType.ELECTRIC_RAIL || tile === TileType.CRUSHER;
      const ice = tile === TileType.ICE;
      const below = r < state.tilesH - 1 ? state.tiles[(r + 1) * state.tilesW + c] : TileType.SOLID;
      const exposedBottom = below === TileType.EMPTY;
      const hash = tileHash(c, r);
      const grit = hash % 14;
      const gradient = ctx.createLinearGradient(x, y, x + 2, y + TILE);
      if (hazard) {
        gradient.addColorStop(0, 'rgba(92, 18, 52, 0.98)');
        gradient.addColorStop(0.4, 'rgba(36, 8, 22, 0.96)');
        gradient.addColorStop(1, 'rgba(10, 4, 10, 1)');
      } else if (ice) {
        gradient.addColorStop(0, 'rgba(36, 78, 82, 0.96)');
        gradient.addColorStop(1, 'rgba(8, 18, 26, 0.98)');
      } else {
        gradient.addColorStop(0, `rgba(${28 + grit}, ${36 + (hash % 10)}, ${42 + (hash % 6)}, 0.98)`);
        gradient.addColorStop(0.42, `rgba(${10 + (hash % 6)}, 16, 22, 0.95)`);
        gradient.addColorStop(1, 'rgba(3, 5, 8, 1)');
      }
      ctx.fillStyle = gradient;
      roundRect(ctx, x + 0.4, y + 0.4, TILE - 0.8, TILE - 0.8, 2.2);
      ctx.fill();
      ctx.strokeStyle = hazard ? 'rgba(255, 43, 214, 0.8)' : ice ? 'rgba(160, 255, 246, 0.55)' : GLASS_EDGE;
      ctx.lineWidth = 0.7;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
      ctx.lineWidth = 0.45;
      roundRect(ctx, x + 2, y + 2.2, TILE - 4, TILE - 4.4, 1.4);
      ctx.stroke();
      if (exposed) {
        ctx.strokeStyle = hazard ? '#ff9ae6' : '#d8fff8';
        ctx.lineWidth = 1.35;
        if (!presentationLite) {
          ctx.shadowColor = hazard ? MAG : TEAL;
          ctx.shadowBlur = 5;
        }
        ctx.beginPath();
        ctx.moveTo(x + 1.4, y + 1.35);
        ctx.lineTo(x + TILE - 1.4, y + 1.35);
        ctx.stroke();
        ctx.shadowBlur = 0;
      }
      if (exposedBottom) {
        ctx.strokeStyle = 'rgba(255, 43, 214, 0.45)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x + 2, y + TILE - 1.4);
        ctx.lineTo(x + TILE - 2, y + TILE - 1.4);
        ctx.stroke();
      }

      if (tile === TileType.CONVEYOR_L || tile === TileType.CONVEYOR_R) {
        const dir = tile === TileType.CONVEYOR_R ? 1 : -1;
        ctx.save();
        ctx.strokeStyle = TEAL;
        ctx.lineWidth = 0.8;
        ctx.setLineDash([3, 3]);
        ctx.lineDashOffset = -tick * 0.6 * dir;
        ctx.beginPath();
        ctx.moveTo(x + 2, y + 8);
        ctx.lineTo(x + 14, y + 8);
        ctx.stroke();
        ctx.restore();
      } else if (tile === TileType.ELECTRIC_RAIL) {
        ctx.save();
        ctx.strokeStyle = MAG;
        ctx.lineWidth = 1;
        ctx.setLineDash([2, 2]);
        ctx.lineDashOffset = -tick;
        ctx.beginPath();
        ctx.moveTo(x + 2, y + 8);
        ctx.lineTo(x + 14, y + 8);
        ctx.stroke();
        ctx.restore();
      } else if (tile === TileType.BOUNCE_PAD) {
        ctx.fillStyle = TEAL;
        ctx.beginPath();
        ctx.moveTo(x + 3, y + 12);
        ctx.lineTo(x + 8, y + 4);
        ctx.lineTo(x + 13, y + 12);
        ctx.fill();
      } else if (tile === TileType.GOAL_DOOR) {
        ctx.strokeStyle = TEAL;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(x + 8, y + 10, 5, Math.PI, 0);
        ctx.stroke();
      } else if (tile !== TileType.SPIKE && hash % 5 !== 0) {
        drawTileInlay(ctx, x, y, hash);
      }
    }
  }
}

function drawHero(
  ctx: CanvasRenderingContext2D,
  state: SimState,
  x: number,
  y: number,
  tick: number,
): void {
  const p = state.player;
  const bob = p.grounded ? Math.sin(tick * 0.45) * 0.8 : 0;
  const slide = p.sliding || p.crouching;
  const cx = x + p.w * 0.5;
  const foot = y + p.h;
  const facing = p.facing;
  const alpha = p.invulnTimer > 0 && (tick & 2) !== 0 ? 0.45 : 1;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(cx, foot);
  ctx.scale(facing, 1);

  if (p.impulseTimer > 0) {
    ctx.save();
    ctx.rotate(tick * 0.08);
    ctx.strokeStyle = MAG;
    ctx.shadowColor = MAG;
    ctx.shadowBlur = 16;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i;
      const px = Math.cos(a) * 16;
      const py = Math.sin(a) * 16 - 14;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
  ctx.beginPath();
  ctx.ellipse(0, 1.2, 8, 2.1, 0, 0, Math.PI * 2);
  ctx.fill();

  const stride = p.grounded && Math.abs(p.vx) > 0.2 ? Math.sin(tick * 0.55) : 0;
  const hip = slide ? -7 : -13 + bob;
  ctx.fillStyle = '#07141a';
  ctx.strokeStyle = TEAL;
  ctx.lineWidth = 1.15;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (!presentationLite) {
    ctx.shadowColor = TEAL;
    ctx.shadowBlur = 8;
  }

  const drawLeg = (side: number): void => {
    const swing = stride * side;
    const kneeX = swing * 3.2;
    const kneeY = hip + (slide ? 3 : 6);
    const footX = swing * 1.4;
    const footY = slide ? -2 : 0;
    ctx.beginPath();
    ctx.moveTo(side * 1.6, hip + 1);
    ctx.lineTo(kneeX, kneeY);
    ctx.lineTo(footX, footY);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(kneeX, kneeY, 1.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(footX + 1.2, footY, 2.4, 1.15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  };
  drawLeg(-1);
  drawLeg(1);

  const chestY = slide ? hip - 4 : hip - 7;
  ctx.beginPath();
  ctx.moveTo(0, chestY - 8);
  ctx.lineTo(6.2, chestY - 3);
  ctx.lineTo(4.6, chestY + 5);
  ctx.lineTo(-4.6, chestY + 5);
  ctx.lineTo(-6.2, chestY - 3);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(-6.4, chestY - 4, 2.1, 0, Math.PI * 2);
  ctx.arc(6.4, chestY - 4, 2.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.shadowBlur = presentationLite ? 0 : 10;
  ctx.shadowColor = MAG;
  ctx.fillStyle = p.hurtTimer > 0 ? '#ffffff' : MAG;
  ctx.beginPath();
  ctx.arc(0, chestY - 1, 2.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#fff6fd';
  ctx.lineWidth = 0.45;
  ctx.stroke();

  const armSwing = p.attackTimer > 0 ? -1.05 : stride * 0.5;
  ctx.strokeStyle = TEAL;
  ctx.lineWidth = 1.35;
  ctx.shadowColor = TEAL;
  ctx.beginPath();
  ctx.moveTo(4, chestY - 3);
  ctx.quadraticCurveTo(8, chestY - 1, 9.5, chestY + armSwing * 5);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-3, chestY - 2);
  ctx.quadraticCurveTo(-7, chestY + 1, -6, chestY + 4 - stride * 2);
  ctx.stroke();
  ctx.fillStyle = MAG;
  ctx.beginPath();
  ctx.arc(9.5, chestY + armSwing * 5, 1.5, 0, Math.PI * 2);
  ctx.fill();
  if (p.attackTimer > 0) {
    ctx.strokeStyle = '#fff6fd';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(10, chestY, 8, -1.1, 0.55);
    ctx.stroke();
  }

  const headY = slide ? chestY - 6 : chestY - 11;
  ctx.fillStyle = '#07141a';
  ctx.strokeStyle = TEAL;
  ctx.lineWidth = 1.2;
  ctx.shadowColor = TEAL;
  ctx.shadowBlur = presentationLite ? 0 : 8;
  ctx.beginPath();
  ctx.arc(0.4, headY, 4.7, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0.4, headY - 4.4);
  ctx.lineTo(1.6, headY - 7.2);
  ctx.stroke();
  ctx.fillStyle = MAG;
  ctx.beginPath();
  ctx.arc(1.6, headY - 7.4, 0.9, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = p.hurtTimer > 0 ? '#ffffff' : TEAL;
  ctx.beginPath();
  ctx.moveTo(1.2, headY - 1.5);
  ctx.lineTo(4.6, headY - 0.2);
  ctx.lineTo(1.2, headY + 1.2);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

function drawScarf(ctx: CanvasRenderingContext2D, state: SimState, camX: number, camY: number): void {
  const nodes = state.player.scarf;
  if (nodes.length < 2) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = MAG;
  ctx.shadowColor = MAG;
  ctx.shadowBlur = 14;
  ctx.lineWidth = 2.1;
  ctx.beginPath();
  ctx.moveTo(nodes[0].x - camX, nodes[0].y - camY);
  for (let i = 1; i < nodes.length; i++) {
    const prev = nodes[i - 1];
    const cur = nodes[i];
    const mx = (prev.x + cur.x) * 0.5 - camX;
    const my = (prev.y + cur.y) * 0.5 - camY;
    ctx.quadraticCurveTo(prev.x - camX, prev.y - camY, mx, my);
  }
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = TEAL;
  ctx.globalAlpha = 0.8;
  ctx.lineWidth = 0.7;
  ctx.stroke();
  const tip = nodes[nodes.length - 1];
  ctx.fillStyle = TEAL;
  ctx.beginPath();
  ctx.arc(tip.x - camX, tip.y - camY, 1.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawHook(ctx: CanvasRenderingContext2D, state: SimState, tipX: number, tipY: number, camX: number, camY: number, px: number, py: number): void {
  const phase = state.player.hook.phase;
  if (phase === 'idle') return;
  const ox = px + state.player.w * 0.5 - camX;
  const oy = py + 8 - camY;
  const tx = tipX - camX;
  const ty = tipY - camY;
  ctx.save();
  ctx.strokeStyle = TEAL;
  ctx.shadowColor = TEAL;
  ctx.shadowBlur = 12;
  ctx.lineWidth = 1.2;
  ctx.setLineDash([2.5, 3.5]);
  ctx.lineDashOffset = -state.tick * 0.8;
  ctx.beginPath();
  ctx.moveTo(ox, oy);
  ctx.lineTo(tx, ty);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = MAG;
  ctx.beginPath();
  ctx.arc(tx, ty, 2.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#e9fbff';
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.arc(tx, ty, 4.2, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function familyOf(id: string): string {
  if (id.includes('dummy')) return 'dummy';
  if (
    id.includes('shield') ||
    id.includes('aegis') ||
    id.includes('enforcer') ||
    id.includes('sentinel') ||
    id.includes('vanguard') ||
    id.includes('guard')
  ) {
    return 'shield';
  }
  if (id.includes('turret') || id.includes('cannon') || id.includes('welder')) return 'turret';
  if (id.includes('hopper')) return 'hopper';
  if (id.includes('drone') || id.includes('wing') || id.includes('jet') || id.includes('interceptor')) {
    return 'flyer';
  }
  if (id.includes('crawl') || id.includes('driller') || id.includes('stalker')) return 'crawler';
  if (id.includes('spawn') || id.includes('pod')) return 'spawner';
  if (id.includes('hazard') || id.includes('orb') || id.includes('plasma')) return 'hazard';
  return 'trooper';
}

function drawEnemyBody(
  ctx: CanvasRenderingContext2D,
  family: string,
  cx: number,
  cy: number,
  w: number,
  h: number,
  tick: number,
  facing: number,
  hurt: boolean,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(facing || 1, 1);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.fillStyle = '#071016';
  ctx.strokeStyle = hurt ? '#ffffff' : TEAL;
  ctx.lineWidth = 1.15;
  if (hurt && !presentationLite) {
    ctx.shadowColor = '#ffffff';
    ctx.shadowBlur = 8;
  }

  if (family === 'shield') {
    ctx.beginPath();
    ctx.moveTo(-w * 0.15, -h * 0.42);
    ctx.lineTo(w * 0.55, -h * 0.28);
    ctx.lineTo(w * 0.55, h * 0.28);
    ctx.lineTo(-w * 0.15, h * 0.42);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = MAG;
    ctx.beginPath();
    ctx.moveTo(w * 0.15, -h * 0.12);
    ctx.lineTo(w * 0.38, 0);
    ctx.lineTo(w * 0.15, h * 0.12);
    ctx.stroke();
    ctx.strokeStyle = hurt ? '#ffffff' : TEAL;
    ctx.beginPath();
    ctx.arc(-w * 0.22, -h * 0.05, h * 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (family === 'turret') {
    ctx.fillRect(-w * 0.38, h * 0.05, w * 0.76, h * 0.38);
    ctx.strokeRect(-w * 0.38, h * 0.05, w * 0.76, h * 0.38);
    ctx.beginPath();
    ctx.arc(0, -h * 0.02, w * 0.28, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.save();
    ctx.rotate(Math.sin(tick * 0.08) * 0.4);
    ctx.fillStyle = MAG;
    ctx.fillRect(0, -1.3, w * 0.62, 2.6);
    ctx.restore();
  } else if (family === 'hopper') {
    ctx.beginPath();
    ctx.moveTo(0, h * 0.45);
    ctx.lineTo(-w * 0.28, h * 0.05);
    ctx.lineTo(0, -h * 0.15);
    ctx.lineTo(w * 0.28, h * 0.05);
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, -h * 0.28, w * 0.28, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = MAG;
    ctx.beginPath();
    ctx.arc(w * 0.08, -h * 0.3, 1.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (family === 'flyer') {
    const flap = Math.sin(tick * 0.25) * h * 0.12;
    ctx.beginPath();
    ctx.moveTo(-w * 0.1, 0);
    ctx.quadraticCurveTo(-w * 0.7, -h * 0.45 + flap, -w * 0.15, -h * 0.05);
    ctx.moveTo(w * 0.1, 0);
    ctx.quadraticCurveTo(w * 0.75, -h * 0.2 - flap, w * 0.15, h * 0.05);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, Math.min(w, h) * 0.28, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = MAG;
    ctx.fillRect(-1, -0.6, 3.2, 1.2);
  } else if (family === 'crawler') {
    ctx.beginPath();
    ctx.ellipse(0, h * 0.05, w * 0.48, h * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(i * w * 0.22, h * 0.12);
      ctx.lineTo(i * w * 0.32, h * 0.42);
      ctx.stroke();
    }
    ctx.fillStyle = MAG;
    ctx.beginPath();
    ctx.arc(w * 0.22, -h * 0.02, 1.3, 0, Math.PI * 2);
    ctx.fill();
  } else if (family === 'spawner') {
    ctx.beginPath();
    ctx.arc(0, 0, w * 0.28, 0, Math.PI * 2);
    ctx.arc(-w * 0.28, h * 0.08, w * 0.18, 0, Math.PI * 2);
    ctx.arc(w * 0.26, h * 0.1, w * 0.16, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = MAG;
    ctx.beginPath();
    ctx.arc(0, 0, w * 0.12 + Math.sin(tick * 0.1) * 0.4, 0, Math.PI * 2);
    ctx.stroke();
  } else if (family === 'hazard') {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i - Math.PI / 2 + tick * 0.02;
      const rad = i % 2 === 0 ? w * 0.48 : w * 0.22;
      const px = Math.cos(a) * rad;
      const py = Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = MAG;
    ctx.stroke();
  } else if (family === 'dummy') {
    ctx.beginPath();
    ctx.arc(0, 0, w * 0.38, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, w * 0.16, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-w * 0.42, 0);
    ctx.lineTo(w * 0.42, 0);
    ctx.moveTo(0, -h * 0.42);
    ctx.lineTo(0, h * 0.42);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(0, -h * 0.46);
    ctx.lineTo(w * 0.32, -h * 0.16);
    ctx.lineTo(w * 0.22, h * 0.28);
    ctx.lineTo(-w * 0.22, h * 0.28);
    ctx.lineTo(-w * 0.32, -h * 0.16);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-w * 0.12, h * 0.28);
    ctx.lineTo(-w * 0.2, h * 0.48);
    ctx.moveTo(w * 0.12, h * 0.28);
    ctx.lineTo(w * 0.18, h * 0.48);
    ctx.stroke();
    ctx.fillStyle = MAG;
    ctx.beginPath();
    ctx.moveTo(w * 0.05, -h * 0.08);
    ctx.lineTo(w * 0.2, -h * 0.02);
    ctx.lineTo(w * 0.05, h * 0.05);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawEnemies(ctx: CanvasRenderingContext2D, prev: RenderSnapshot, state: SimState, alpha: number, camX: number, camY: number): void {
  for (let i = 0; i < state.enemies.length; i++) {
    const e = state.enemies[i];
    if (e.dead || e.grabbed) continue;
    const prevPos = prev.enemyPos[e.id];
    const x = lerp(prevPos?.x ?? e.x, e.x, alpha);
    const y = lerp(prevPos?.y ?? e.y, e.y, alpha);
    const cx = x + e.w * 0.5 - camX;
    const cy = y + e.h * 0.5 - camY;
    drawEnemyBody(ctx, familyOf(e.archetypeId), cx, cy, e.w, e.h, state.tick, e.facing, e.hurtFlash > 0);
    if (e.shielded) {
      ctx.strokeStyle = 'rgba(20, 241, 217, 0.45)';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(e.w, e.h) * 0.62, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}

function drawBoss(ctx: CanvasRenderingContext2D, prev: RenderSnapshot, state: SimState, alpha: number, camX: number, camY: number): void {
  const boss = state.boss;
  if (!boss || !boss.active || boss.defeated) return;
  const bx = lerp(prev.bossPos?.x ?? boss.x, boss.x, alpha);
  const by = lerp(prev.bossPos?.y ?? boss.y, boss.y, alpha);
  const cx = bx + boss.w * 0.5 - camX;
  const cy = by + boss.h * 0.5 - camY;
  const desperate = boss.desperationTriggered;
  drawSolid(
    ctx,
    desperate ? DODECA : ICOSA,
    cx,
    cy,
    Math.max(18, boss.w * 0.55),
    state.tick * (desperate ? 0.05 : 0.02),
    desperate ? MAG : TEAL,
    desperate ? '#fff6fd' : MAG,
    true,
    true,
  );
}

function drawProjectiles(ctx: CanvasRenderingContext2D, prev: RenderSnapshot, state: SimState, alpha: number, camX: number, camY: number): void {
  for (let i = 0; i < state.projectiles.length; i++) {
    const pr = state.projectiles[i];
    const prevPos = prev.projPos[pr.id];
    const x = lerp(prevPos?.x ?? pr.x, pr.x, alpha);
    const y = lerp(prevPos?.y ?? pr.y, pr.y, alpha);
    const cx = x + pr.w * 0.5 - camX;
    const cy = y + pr.h * 0.5 - camY;
    const friendly = pr.owner === 'player' || pr.owner === 'thrown';
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(Math.atan2(pr.vy, pr.vx));
    ctx.fillStyle = friendly ? TEAL : MAG;
    ctx.shadowColor = friendly ? TEAL : MAG;
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(6, 0);
    ctx.lineTo(-4, 2.4);
    ctx.lineTo(-2, 0);
    ctx.lineTo(-4, -2.4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

function drawPickups(ctx: CanvasRenderingContext2D, state: SimState, camX: number, camY: number): void {
  for (let i = 0; i < state.pickups.length; i++) {
    const item = state.pickups[i];
    if (item.collected) continue;
    const bob = Math.sin(state.tick * 0.12 + item.id) * 2;
    const cx = item.x - camX;
    const cy = item.y + bob - camY;
    const heal = item.kind.startsWith('health');
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(state.tick * 0.02);
    ctx.strokeStyle = heal ? TEAL : MAG;
    ctx.fillStyle = heal ? 'rgba(20, 241, 217, 0.25)' : 'rgba(255, 43, 214, 0.22)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const a = (Math.PI / 3) * k;
      const px = Math.cos(a) * 5;
      const py = Math.sin(a) * 5;
      if (k === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

function drawProps(ctx: CanvasRenderingContext2D, state: SimState, camX: number, camY: number): void {
  for (let i = 0; i < state.props.length; i++) {
    const prop = state.props[i];
    const x = prop.x - camX;
    const y = prop.y - camY;
    if (prop.kind === 'checkpoint') {
      ctx.strokeStyle = prop.activated ? TEAL : 'rgba(20, 241, 217, 0.4)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(x + prop.w * 0.5, y + prop.h * 0.55, 7, Math.PI, 0);
      ctx.lineTo(x + prop.w * 0.5 + 7, y + prop.h);
      ctx.lineTo(x + prop.w * 0.5 - 7, y + prop.h);
      ctx.stroke();
    } else if (prop.kind === 'hub_terminal') {
      drawMetatron(ctx, x + prop.w * 0.5, y + prop.h * 0.45, 7, state.tick * 0.01, state.tick * 0.5, 0.9);
    } else {
      drawSolid(ctx, CUBE, x + prop.w * 0.5, y + prop.h * 0.5, prop.w * 0.45, 0.6, TEAL, MAG, false, false);
    }
  }
}

function drawParticles(ctx: CanvasRenderingContext2D, pool: ParticlePool, camX: number, camY: number): void {
  const slots = pool.slots;
  for (let i = 0; i < slots.length; i++) {
    const p = slots[i];
    if (!p.active) continue;
    const life = Math.max(0, Math.min(1, p.life / p.maxLife));
    const x = p.x - camX;
    const y = p.y - camY;
    const magenta = p.kind === 'explosion' || p.kind === 'hit' || p.kind === 'shard';
    ctx.save();
    ctx.globalAlpha = life;
    ctx.fillStyle = magenta ? MAG : TEAL;
    ctx.strokeStyle = magenta ? TEAL : MAG;
    ctx.translate(x, y);
    if (p.kind === 'shockring') {
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(0, 0, p.size + (1 - life) * 10, 0, Math.PI * 2);
      ctx.stroke();
    } else if (p.kind === 'heal') {
      ctx.rotate(Math.PI / 4);
      ctx.fillRect(-1.2, -4, 2.4, 8);
      ctx.fillRect(-4, -1.2, 8, 2.4);
    } else {
      ctx.rotate(life * 4);
      ctx.beginPath();
      ctx.moveTo(0, -p.size);
      ctx.lineTo(p.size * 0.7, p.size * 0.6);
      ctx.lineTo(-p.size * 0.7, p.size * 0.6);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawForeground(
  ctx: CanvasRenderingContext2D,
  camX: number,
  camY: number,
  tick: number,
): void {
  ctx.save();
  ctx.globalAlpha = 0.34;
  ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    const span = VIEW_W + 50;
    let x = (i * 78 - camX * 0.72) % span;
    if (x < 0) x += span;
    x -= 20;
    const len = 16 + (i % 4) * 8 + Math.sin(tick * 0.05 + i) * 3;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(20, 241, 217, 0.8)' : 'rgba(255, 43, 214, 0.7)';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(x, -2);
    ctx.quadraticCurveTo(x + 8, len * 0.45, x - 3, len);
    ctx.stroke();
    ctx.fillStyle = ctx.strokeStyle;
    ctx.beginPath();
    ctx.arc(x - 3, len, 1.35, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 0.5;
  for (let i = 0; i < 12; i++) {
    const spanX = VIEW_W + 24;
    let x = (i * 47 - camX * 1.25 + tick * 0.2) % spanX;
    if (x < 0) x += spanX;
    x -= 8;
    const spanY = VIEW_H - 20;
    let y = (i * 29 + camY * 0.55) % spanY;
    if (y < 0) y += spanY;
    y += 8;
    ctx.fillStyle = i % 2 === 0 ? TEAL : MAG;
    const size = i % 3 === 0 ? 2 : 1.1;
    ctx.fillRect(x, y, size, size);
  }
  ctx.restore();
}

function glassPanel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  ctx.fillStyle = 'rgba(6, 10, 14, 0.72)';
  roundRect(ctx, x, y, w, h, 4);
  ctx.fill();
  ctx.strokeStyle = 'rgba(20, 241, 217, 0.65)';
  ctx.lineWidth = 0.8;
  ctx.stroke();
}

function drawHud(
  ctx: CanvasRenderingContext2D,
  state: SimState,
  modality: InputModality,
  fps: number | undefined,
): void {
  if (state.screen === 'title' || state.screen === 'file_select') return;
  const player = state.player;
  const safe = 12;
  ctx.save();
  ctx.font = '600 7px Outfit, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';

  const badge = modality === 'gamepad' ? 'PAD' : modality === 'touch' ? 'TOUCH' : 'KEYS';
  const fpsLabel = fps && fps > 0 ? ` ${Math.round(fps)}` : '';
  const info = `${badge}${fpsLabel}  B ${state.progression.bits}`;
  const infoW = Math.ceil(ctx.measureText(info).width) + 16;
  const infoX = VIEW_W - safe - infoW;
  const vitalsW = Math.min(150, infoX - safe - 8);

  glassPanel(ctx, safe, safe, vitalsW, 30);
  const barX = safe + 8;
  const barW = vitalsW - 16;
  const hpRatio = Math.max(0, Math.min(1, player.hp / Math.max(1, player.maxHp)));
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  roundRect(ctx, barX, safe + 6, barW, 6, 2);
  ctx.fill();
  ctx.fillStyle = hpRatio < 0.28 ? MAG : TEAL;
  roundRect(ctx, barX, safe + 6, Math.max(2, barW * hpRatio), 6, 2);
  ctx.fill();

  const surge = player.impulseTimer > 0;
  const ready = !surge && player.impulseGauge >= 100;
  const ratio = surge ? player.impulseTimer / 210 : player.impulseGauge / 100;
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  roundRect(ctx, barX, safe + 16, barW, 5, 2);
  ctx.fill();
  ctx.fillStyle = surge || ready ? MAG : 'rgba(20, 241, 217, 0.85)';
  roundRect(ctx, barX, safe + 16, Math.max(0, barW * Math.max(0, Math.min(1, ratio))), 5, 2);
  ctx.fill();

  glassPanel(ctx, infoX, safe, infoW, 18);
  ctx.fillStyle = TEAL;
  ctx.fillText(info, infoX + 8, safe + 9);

  if (player.comboCount >= 2 && player.comboTimer > 0) {
    const rank =
      player.comboCount >= 16
        ? 'APEX'
        : player.comboCount >= 10
          ? 'SURGE'
          : player.comboCount >= 6
            ? 'RUSH'
            : player.comboCount >= 3
              ? 'FLOW'
              : 'HIT';
    const label = `${player.comboCount} ${rank}`;
    ctx.font = '700 11px Syne, sans-serif';
    ctx.fillStyle = player.comboCount >= 10 ? MAG : TEAL;
    ctx.fillText(label, 10, 52);
  }

  const boss = state.boss;
  if (boss && boss.active && !boss.defeated) {
    const ratioBoss = Math.max(0, Math.min(1, boss.hp / Math.max(1, boss.maxHp)));
    glassPanel(ctx, 90, VIEW_H - 26, 220, 16);
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    roundRect(ctx, 98, VIEW_H - 21, 204, 6, 2);
    ctx.fill();
    ctx.fillStyle = boss.desperationTriggered ? MAG : TEAL;
    roundRect(ctx, 98, VIEW_H - 21, 204 * ratioBoss, 6, 2);
    ctx.fill();
    ctx.font = '600 6px Outfit, sans-serif';
    ctx.fillStyle = '#e9fbff';
    ctx.fillText(boss.name.toUpperCase(), 98, VIEW_H - 28);
  }
  ctx.restore();
}

function drawIntroFade(ctx: CanvasRenderingContext2D, iris: number): void {
  if (iris <= 0.02) return;
  ctx.save();
  ctx.globalAlpha = Math.min(1, iris);
  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.restore();
}

function drawVignette(ctx: CanvasRenderingContext2D, bloom: boolean, impulse: boolean): void {
  const g = ctx.createRadialGradient(200, 118, 150, 200, 118, 250);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, bloom ? 'rgba(0,0,0,0.28)' : 'rgba(0,0,0,0.12)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  if (impulse) {
    ctx.strokeStyle = 'rgba(255, 43, 214, 0.4)';
    ctx.lineWidth = 2;
    ctx.strokeRect(6, 6, VIEW_W - 12, VIEW_H - 12);
  }
}

export class SacredRenderer implements GameRenderer {
  public readonly backend = 'canvas2d' as const;

  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private readonly particles = new ParticlePool();
  private lastTick = -1;
  private iris = 1;
  private seenKey = '';
  private bossName = '';
  private bossTitle = '';
  private bossIntro = 0;

  public init(
    canvas: HTMLCanvasElement,
    _atlasCanvas: HTMLCanvasElement | null,
    _atlasRegions: Record<string, AtlasRect>,
    _sourcePalette?: Palette6,
  ): void {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
  }

  public setAtlas(): void {}

  public setSourcePalette(): void {}

  public setCustomSpriteOverride(): void {}

  public triggerBossIntro(name: string, title: string): void {
    this.bossName = name;
    this.bossTitle = title;
    this.bossIntro = 90;
  }

  public spawnEventParticles(event: SimEvent): void {
    if (event.type === 'bossIntro') {
      this.triggerBossIntro(event.name, event.title);
      return;
    }
    this.particles.spawnFromEvent(event);
  }

  public dispose(): void {
    this.particles.clear();
    this.ctx = null;
    this.canvas = null;
  }

  private fit(scaleMode: ScaleMode): void {
    const canvas = this.canvas;
    const ctx = this.ctx;
    if (!canvas || !ctx) return;
    const parent = canvas.parentElement;
    const cssW = parent?.clientWidth ?? VIEW_W;
    const cssH = parent?.clientHeight ?? VIEW_H;
    const shortSide = Math.min(cssW, cssH);
    const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    presentationLite = coarse || shortSide <= 520;
    const dpr = Math.min(presentationLite ? 1.25 : 2, Math.max(1, window.devicePixelRatio || 1));
    let viewW = cssW;
    let viewH = cssH;
    if (scaleMode === 'integer') {
      const mult = Math.max(1, Math.floor(Math.min(cssW / VIEW_W, cssH / VIEW_H)));
      viewW = VIEW_W * mult;
      viewH = VIEW_H * mult;
    } else if (scaleMode === 'fill') {
      const scale = Math.max(cssW / VIEW_W, cssH / VIEW_H);
      viewW = VIEW_W * scale;
      viewH = VIEW_H * scale;
    } else {
      const scale = Math.min(cssW / VIEW_W, cssH / VIEW_H);
      viewW = VIEW_W * scale;
      viewH = VIEW_H * scale;
    }
    viewW = Math.max(160, Math.round(viewW));
    viewH = Math.max(96, Math.round(viewH));
    canvas.style.width = `${viewW}px`;
    canvas.style.height = `${viewH}px`;
    canvas.style.imageRendering = 'auto';
    let bw = Math.round(viewW * dpr);
    let bh = Math.round(viewH * dpr);
    const maxPixels = presentationLite ? 900 * 700 : 1600 * 1000;
    if (bw * bh > maxPixels) {
      const shrink = Math.sqrt(maxPixels / (bw * bh));
      bw = Math.max(VIEW_W, Math.round(bw * shrink));
      bh = Math.max(VIEW_H, Math.round(bh * shrink));
    }
    if (canvas.width !== bw) canvas.width = bw;
    if (canvas.height !== bh) canvas.height = bh;
    ctx.setTransform(bw / VIEW_W, 0, 0, bh / VIEW_H, 0, 0);
    ctx.imageSmoothingEnabled = true;
  }

  public render(
    prev: RenderSnapshot,
    state: SimState,
    interpAlpha: number,
    settings: RenderSettings,
    _activePalette: Palette6,
    _stagePalette: StageDefinition['palette'],
    _stageMeta?: StageRenderMeta,
    activeModality: InputModality = 'keyboard',
    fps?: number,
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;
    this.fit(settings.scaleMode);

    const alpha = settings.classicSnap60 ? 1 : Math.max(0, Math.min(1, interpAlpha));
    let camX = lerp(prev.cameraX, state.camera.x, alpha);
    let camY = lerp(prev.cameraY, state.camera.y, alpha);
    if (settings.screenShake && state.camera.shakeTimer > 0) {
      camX += Math.sin(state.tick * 2.7) * state.camera.shakeIntensity;
      camY += Math.cos(state.tick * 3.1) * state.camera.shakeIntensity;
    }

    const tickDelta = this.lastTick >= 0 ? Math.max(0, Math.min(4, state.tick - this.lastTick)) : 1;
    this.lastTick = state.tick;
    if (tickDelta > 0) this.particles.update(tickDelta);

    const stageKey = `${state.stageId}:${state.remix}`;
    if (stageKey !== this.seenKey || state.tick < 2) {
      this.seenKey = stageKey;
      this.iris = 1;
    }
    this.iris *= 0.9;
    if (this.bossIntro > 0) this.bossIntro -= 1;

    drawBackdrop(ctx, camX, camY, state.tick);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, VIEW_W, VIEW_H);
    ctx.clip();
    drawTiles(ctx, state, camX, camY, state.tick);
    drawProps(ctx, state, camX, camY);
    drawPickups(ctx, state, camX, camY);
    drawEnemies(ctx, prev, state, alpha, camX, camY);
    drawBoss(ctx, prev, state, alpha, camX, camY);

    const px = lerp(prev.playerX, state.player.x, alpha);
    const py = lerp(prev.playerY, state.player.y, alpha);
    const tipX = lerp(prev.hookTipX, state.player.hook.tipX, alpha);
    const tipY = lerp(prev.hookTipY, state.player.hook.tipY, alpha);
    drawScarf(ctx, state, camX, camY);
    drawHero(ctx, state, px - camX, py - camY, state.tick);
    drawHook(ctx, state, tipX, tipY, camX, camY, px, py);
    drawProjectiles(ctx, prev, state, alpha, camX, camY);
    drawParticles(ctx, this.particles, camX, camY);
    drawForeground(ctx, camX, camY, state.tick);
    ctx.restore();

    if (state.screen === 'title' || state.screen === 'file_select') {
      drawMetatron(ctx, 200, 118, 86, state.tick * 0.004, state.tick * 0.8, 0.72);
      drawSolid(ctx, CUBE, 200, 118, 28, state.tick * 0.008, TEAL, MAG, true, true);
    }

    if (state.boss && state.boss.desperationBannerTicks > 0) {
      ctx.save();
      ctx.globalAlpha = 0.18;
      ctx.fillStyle = MAG;
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      ctx.restore();
    }

    drawVignette(ctx, settings.renderBloom, state.player.impulseTimer > 0);
    drawIntroFade(ctx, this.iris);
    drawHud(ctx, state, activeModality, fps);

    if (this.bossIntro > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, this.bossIntro / 20);
      glassPanel(ctx, 70, 96, 260, 42);
      ctx.fillStyle = TEAL;
      ctx.font = '700 8px Outfit, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(this.bossTitle.toUpperCase(), 200, 112);
      ctx.fillStyle = '#e9fbff';
      ctx.font = '700 14px Syne, sans-serif';
      ctx.fillText(this.bossName.toUpperCase(), 200, 126);
      ctx.restore();
    }

  }
}
