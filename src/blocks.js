// Block type definitions. Each type maps faces -> texture tile index.
import { T } from './textures.js';

export const BLOCK = {
  AIR: 0,
  GRASS: 1,
  DIRT: 2,
  STONE: 3,
  SAND: 4,
  LOG: 5,
  LEAVES: 6,
  PLANKS: 7,
  COBBLE: 8,
  SNOW: 9,
  GLASS: 10,
  WATER: 11,
  BEDROCK: 12,
};

// [top, bottom, side]
export const BLOCK_TILES = {
  [BLOCK.GRASS]:   [T.GRASS_TOP, T.DIRT,    T.GRASS_SIDE],
  [BLOCK.DIRT]:    [T.DIRT,      T.DIRT,    T.DIRT],
  [BLOCK.STONE]:   [T.STONE,     T.STONE,   T.STONE],
  [BLOCK.SAND]:    [T.SAND,      T.SAND,    T.SAND],
  [BLOCK.LOG]:     [T.LOG_TOP,   T.LOG_TOP, T.LOG_SIDE],
  [BLOCK.LEAVES]:  [T.LEAVES,    T.LEAVES,  T.LEAVES],
  [BLOCK.PLANKS]:  [T.PLANKS,    T.PLANKS,  T.PLANKS],
  [BLOCK.COBBLE]:  [T.COBBLE,    T.COBBLE,  T.COBBLE],
  [BLOCK.SNOW]:    [T.SNOW,      T.DIRT,    T.SNOW],
  [BLOCK.GLASS]:   [T.GLASS,     T.GLASS,   T.GLASS],
  [BLOCK.WATER]:   [T.WATER,     T.WATER,   T.WATER],
  [BLOCK.BEDROCK]: [T.BEDROCK,   T.BEDROCK, T.BEDROCK],
};

export const IS_TRANSPARENT = new Set([BLOCK.AIR, BLOCK.WATER, BLOCK.GLASS, BLOCK.LEAVES]);
export const IS_SOLID = new Set([BLOCK.GRASS, BLOCK.DIRT, BLOCK.STONE, BLOCK.SAND, BLOCK.LOG, BLOCK.LEAVES, BLOCK.PLANKS, BLOCK.COBBLE, BLOCK.SNOW, BLOCK.GLASS, BLOCK.BEDROCK]);
export const IS_LIQUID = new Set([BLOCK.WATER]);

// Hotbar selection (palette the player can place)
export const PALETTE = [
  BLOCK.GRASS,
  BLOCK.DIRT,
  BLOCK.STONE,
  BLOCK.COBBLE,
  BLOCK.PLANKS,
  BLOCK.LOG,
  BLOCK.LEAVES,
  BLOCK.SAND,
  BLOCK.GLASS,
];

// face index: 0:+x 1:-x 2:+y(top) 3:-y(bottom) 4:+z 5:-z
export function faceTile(type, face) {
  const tiles = BLOCK_TILES[type];
  if (face === 2) return tiles[0];      // top
  if (face === 3) return tiles[1];      // bottom
  return tiles[2];                       // side
}
