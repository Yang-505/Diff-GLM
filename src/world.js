// Finite voxel world stored in a flat Uint8Array. Provides get/set + procedural generation.
import { Noise } from './noise.js';
import { BLOCK } from './blocks.js';

export const CHUNK = 16;

export class World {
  constructor(wx, wy, wz, seed = 2024) {
    this.wx = wx; this.wy = wy; this.wz = wz;
    this.size = wx * wy * wz;
    this.data = new Uint8Array(this.size);
    this.noise = new Noise(seed);
    this.noise2 = new Noise(seed + 999);
    this.chunksX = Math.ceil(wx / CHUNK);
    this.chunksZ = Math.ceil(wz / CHUNK);
    this.waterLevel = 20;
  }
  idx(x, y, z) {
    if (x < 0 || y < 0 || z < 0 || x >= this.wx || y >= this.wy || z >= this.wz) return -1;
    return (y * this.wz + z) * this.wx + x;
  }
  inBounds(x, y, z) {
    return x >= 0 && y >= 0 && z >= 0 && x < this.wx && y < this.wy && z < this.wz;
  }
  get(x, y, z) {
    const i = this.idx(x, y, z);
    return i < 0 ? BLOCK.AIR : this.data[i];
  }
  set(x, y, z, v) {
    const i = this.idx(x, y, z);
    if (i < 0) return false;
    this.data[i] = v;
    return true;
  }

  generate() {
    const { wx, wy, wz, noise, noise2, waterLevel } = this;
    const baseH = wy;
    // heightmap
    for (let x = 0; x < wx; x++) {
      for (let z = 0; z < wz; z++) {
        // continent-scale + hills
        const continent = noise.fbm2(x * 0.0042, z * 0.0042, 3, 2, 0.5); // -1..1
        const hills = noise.fbm2(x * 0.018, z * 0.018, 4, 2.1, 0.5);
        const detail = noise2.noise2(x * 0.08, z * 0.08) * 0.15;
        // shape: base around waterLevel+ a few, mountains where continent high
        let h = waterLevel + 2
          + continent * 16
          + hills * 10
          + detail * 4;
        // mountains: amplify high areas
        if (continent > 0.25) h += (continent - 0.25) * 60;
        h = Math.floor(h);
        if (h < 1) h = 1;
        if (h >= wy - 1) h = wy - 2;

        const bedrockY = 0;
        for (let y = 0; y <= h; y++) {
          let block;
          if (y === bedrockY) block = BLOCK.BEDROCK;
          else if (y === h) {
            // surface
            if (h <= waterLevel + 1) block = BLOCK.SAND;        // beaches
            else if (h >= 38) block = BLOCK.SNOW;                // peaks
            else block = BLOCK.GRASS;
          } else if (y > h - 4) {
            // subsoil
            if (h <= waterLevel + 1) block = BLOCK.SAND;
            else block = BLOCK.DIRT;
          } else {
            block = BLOCK.STONE;
            // caves
            const cave = noise2.fbm3(x * 0.05, y * 0.08, z * 0.05, 3, 2, 0.5);
            if (cave > 0.42 && y < h - 2 && y > 1) block = BLOCK.AIR;
          }
          if (block !== BLOCK.AIR) this.set(x, y, z, block);
        }
        // fill water up to waterLevel where surface is below it
        if (h < waterLevel) {
          for (let y = h + 1; y <= waterLevel; y++) {
            if (this.get(x, y, z) === BLOCK.AIR) this.set(x, y, z, BLOCK.WATER);
          }
        }
      }
    }

    // trees on grass
    const treeRng = mulberryLike(this.noise2, 4242);
    for (let x = 2; x < wx - 2; x++) {
      for (let z = 2; z < wz - 2; z++) {
        // find surface
        let sy = -1;
        for (let y = wy - 1; y >= 0; y--) {
          const b = this.get(x, y, z);
          if (b !== BLOCK.AIR && b !== BLOCK.WATER) { sy = y; break; }
        }
        if (sy < 0) continue;
        if (this.get(x, sy, z) !== BLOCK.GRASS) continue;
        if (sy < this.waterLevel + 1) continue;
        if (treeRng() > 0.018) continue;
        // ensure spacing via noise
        if (noise.fbm2(x * 0.3, z * 0.3, 2) < 0) continue;
        this.plantTree(x, sy + 1, z, treeRng);
      }
    }
  }

  plantTree(x, y, z, rng) {
    const h = 4 + Math.floor(rng() * 3); // 4..6
    for (let i = 0; i < h; i++) {
      this.set(x, y + i, z, BLOCK.LOG);
    }
    const top = y + h;
    // canopy: layered spheres
    for (let dy = -2; dy <= 1; dy++) {
      const r = dy <= -1 ? 2 : 1;
      for (let dx = -r; dx <= r; dx++) {
        for (let dz = -r; dz <= r; dz++) {
          if (dx === 0 && dz === 0 && dy < 1) continue;
          if (Math.abs(dx) === r && Math.abs(dz) === r && rng() < 0.5) continue;
          const lx = x + dx, ly = top + dy, lz = z + dz;
          if (this.get(lx, ly, lz) === BLOCK.AIR) this.set(lx, ly, lz, BLOCK.LEAVES);
        }
      }
    }
    this.set(x, top + 1, z, BLOCK.LEAVES);
  }
}

// small mulberry32 seeded by noise sample for tree placement determinism
function mulberryLike(noiseObj, seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
