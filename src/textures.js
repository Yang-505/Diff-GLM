// Procedural texture atlas — no external assets. Pixel-art style, 16x16 tiles.
// Tiles laid out in a single row. Index = tile position.
import * as THREE from 'three';

export const TILE = 16;
export const ATLAS_COLS = 16; // tiles per row
export const ATLAS_ROWS = 8;

// Tile indices
export const T = {
  GRASS_TOP: 0,
  GRASS_SIDE: 1,
  DIRT: 2,
  STONE: 3,
  SAND: 4,
  LOG_SIDE: 5,
  LOG_TOP: 6,
  LEAVES: 7,
  PLANKS: 8,
  COBBLE: 9,
  SNOW: 10,
  GLASS: 11,
  BEDROCK: 12,
  WATER: 13,
  FLOWER_GRASS: 14, // unused as side, reserved
};

function makeCanvas() {
  const c = document.createElement('canvas');
  c.width = TILE * ATLAS_COLS;
  c.height = TILE * ATLAS_ROWS;
  return c;
}

// small RNG for texture speckle
function rngFrom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shade(base, amt) {
  const r = Math.max(0, Math.min(255, base[0] + amt));
  const g = Math.max(0, Math.min(255, base[1] + amt));
  const b = Math.max(0, Math.min(255, base[2] + amt));
  return `rgb(${r|0},${g|0},${b|0})`;
}

function tilePos(ctx, index) {
  const col = index % ATLAS_COLS;
  const row = (index / ATLAS_COLS) | 0;
  return { col, row };
}

function fillTile(ctx, index, color) {
  const { col, row } = tilePos(ctx, index);
  ctx.fillStyle = color;
  ctx.fillRect(col * TILE, row * TILE, TILE, TILE);
}

// speckle a tile with variations of base color
function speckle(ctx, index, base, variance, seed = 1) {
  const { col, row } = tilePos(ctx, index);
  const r = rngFrom(seed + index * 977);
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      const v = (r() - 0.5) * 2 * variance;
      ctx.fillStyle = shade(base, v);
      ctx.fillRect(col * TILE + x, row * TILE + y, 1, 1);
    }
  }
}

function drawGrassTop(ctx, index) {
  const base = [86, 156, 78];
  speckle(ctx, index, base, 22, 7);
  // a few brighter blades
  const { col, row } = tilePos(ctx, index);
  const r = rngFrom(99);
  ctx.fillStyle = shade(base, 40);
  for (let i = 0; i < 26; i++) {
    const x = (r() * TILE) | 0, y = (r() * TILE) | 0;
    ctx.fillRect(col * TILE + x, row * TILE + y, 1, 1);
  }
}

function drawGrassSide(ctx, index) {
  // dirt body
  speckle(ctx, index, [120, 80, 50], 18, 5);
  const { col, row } = tilePos(ctx, index);
  // grass overlay on top 4 rows with irregular fringe
  const base = [86, 156, 78];
  const r = rngFrom(13);
  for (let x = 0; x < TILE; x++) {
    const h = 3 + ((r() * 3) | 0); // fringe depth
    for (let y = 0; y < h; y++) {
      ctx.fillStyle = shade(base, (r() - 0.5) * 30);
      ctx.fillRect(col * TILE + x, row * TILE + y, 1, 1);
    }
  }
}

function drawDirt(ctx, index) { speckle(ctx, index, [120, 80, 50], 20, 21); }
function drawStone(ctx, index) {
  speckle(ctx, index, [128, 128, 132], 16, 3);
  const { col, row } = tilePos(ctx, index);
  const r = rngFrom(41);
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  for (let i = 0; i < 6; i++) {
    const x = (r() * (TILE - 4)) | 0, y = (r() * (TILE - 4)) | 0;
    ctx.fillRect(col * TILE + x, row * TILE + y, 2 + (r() * 3 | 0), 1);
  }
}
function drawCobble(ctx, index) {
  speckle(ctx, index, [110, 110, 114], 22, 71);
  const { col, row } = tilePos(ctx, index);
  const r = rngFrom(81);
  ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 1;
  // grid of cobbles
  const cells = [[0,0,7,7],[8,0,7,6],[0,8,5,7],[6,8,9,7]];
  for (const [x,y,w,h] of cells) {
    ctx.strokeRect(col*TILE+x+0.5, row*TILE+y+0.5, w, h);
  }
}
function drawSand(ctx, index) { speckle(ctx, index, [224, 206, 138], 14, 91); }
function drawLogSide(ctx, index) {
  const base = [96, 64, 36];
  speckle(ctx, index, base, 12, 101);
  const { col, row } = tilePos(ctx, index);
  // vertical bark lines
  ctx.fillStyle = 'rgba(60,40,20,0.5)';
  for (let x = 0; x < TILE; x += 4) {
    ctx.fillRect(col * TILE + x, row * TILE, 1, TILE);
  }
}
function drawLogTop(ctx, index) {
  const base = [150, 110, 64];
  speckle(ctx, index, base, 12, 111);
  const { col, row } = tilePos(ctx, index);
  const cx = col * TILE + 8, cy = row * TILE + 8;
  ctx.strokeStyle = 'rgba(80,55,30,0.7)';
  for (let r = 2; r <= 7; r += 2) {
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  }
}
function drawLeaves(ctx, index) {
  const base = [54, 120, 48];
  speckle(ctx, index, base, 36, 121);
  const { col, row } = tilePos(ctx, index);
  const r = rngFrom(131);
  ctx.fillStyle = shade(base, -40);
  for (let i = 0; i < 20; i++) {
    const x = (r() * TILE) | 0, y = (r() * TILE) | 0;
    ctx.fillRect(col * TILE + x, row * TILE + y, 1, 1);
  }
  // transparency holes
  ctx.fillStyle = 'rgba(0,0,0,0)';
  // (we keep leaves opaque-ish; alpha handled by material)
}
function drawPlanks(ctx, index) {
  const base = [170, 124, 70];
  speckle(ctx, index, base, 10, 141);
  const { col, row } = tilePos(ctx, index);
  ctx.fillStyle = 'rgba(90,60,30,0.45)';
  for (let y = 0; y < TILE; y += 4) ctx.fillRect(col*TILE, row*TILE+y, TILE, 1);
  // vertical seams offset per row
  ctx.fillStyle = 'rgba(90,60,30,0.3)';
  ctx.fillRect(col*TILE+7, row*TILE, 1, 4);
  ctx.fillRect(col*TILE+3, row*TILE+4, 1, 4);
  ctx.fillRect(col*TILE+11, row*TILE+8, 1, 4);
  ctx.fillRect(col*TILE+5, row*TILE+12, 1, 4);
}
function drawSnow(ctx, index) { speckle(ctx, index, [240, 245, 252], 10, 151); }
function drawGlass(ctx, index) {
  const { col, row } = tilePos(ctx, index);
  ctx.clearRect(col*TILE, row*TILE, TILE, TILE);
  ctx.fillStyle = 'rgba(180,220,240,0.18)';
  ctx.fillRect(col*TILE, row*TILE, TILE, TILE);
  ctx.strokeStyle = 'rgba(220,240,255,0.7)';
  ctx.strokeRect(col*TILE+0.5, row*TILE+0.5, TILE-1, TILE-1);
  // highlight streak
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath(); ctx.moveTo(col*TILE+3, row*TILE+3); ctx.lineTo(col*TILE+7, row*TILE+9); ctx.stroke();
}
function drawBedrock(ctx, index) {
  speckle(ctx, index, [60, 60, 66], 28, 161);
  const { col, row } = tilePos(ctx, index);
  const r = rngFrom(171);
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  for (let i = 0; i < 10; i++) {
    const x=(r()*TILE)|0, y=(r()*TILE)|0;
    ctx.fillRect(col*TILE+x, row*TILE+y, 1, 1);
  }
}
function drawWater(ctx, index) {
  speckle(ctx, index, [40, 90, 180], 16, 181);
  const { col, row } = tilePos(ctx, index);
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  const r = rngFrom(191);
  for (let i = 0; i < 10; i++) {
    const x=(r()*TILE)|0, y=(r()*TILE)|0;
    ctx.fillRect(col*TILE+x, row*TILE+y, 2, 1);
  }
}

export function buildAtlas() {
  const canvas = makeCanvas();
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const map = {
    [T.GRASS_TOP]: drawGrassTop,
    [T.GRASS_SIDE]: drawGrassSide,
    [T.DIRT]: drawDirt,
    [T.STONE]: drawStone,
    [T.SAND]: drawSand,
    [T.LOG_SIDE]: drawLogSide,
    [T.LOG_TOP]: drawLogTop,
    [T.LEAVES]: drawLeaves,
    [T.PLANKS]: drawPlanks,
    [T.COBBLE]: drawCobble,
    [T.SNOW]: drawSnow,
    [T.GLASS]: drawGlass,
    [T.BEDROCK]: drawBedrock,
    [T.WATER]: drawWater,
  };
  for (const [idx, fn] of Object.entries(map)) fn(ctx, +idx);

  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return { texture: tex, canvas };
}

// UV rect for a tile index in atlas (used by mesher)
export function tileUV(index) {
  const col = index % ATLAS_COLS;
  const row = (index / ATLAS_COLS) | 0;
  // flip row so 0 is top
  const u0 = col / ATLAS_COLS;
  const u1 = (col + 1) / ATLAS_COLS;
  const v1 = 1 - row / ATLAS_ROWS;
  const v0 = 1 - (row + 1) / ATLAS_ROWS;
  // inset to avoid bleeding
  const pad = 0.5 / (ATLAS_COLS * TILE);
  return [u0 + pad, v0 + pad, u1 - pad, v1 - pad];
}
