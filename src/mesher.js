// Chunk mesher: builds BufferGeometry per chunk with face culling + baked ambient occlusion.
// Produces two geometries: opaque (solids + glass + leaves) and water.
import * as THREE from 'three';
import { CHUNK } from './world.js';
import { BLOCK, IS_TRANSPARENT, IS_LIQUID, faceTile } from './blocks.js';
import { tileUV } from './textures.js';

// face = { dir, corners[4], ao[4] -> [s1,s2,c] offsets, uv[4] }
const FACES = [
  { // +X
    dir: [1, 0, 0], shade: 0.62,
    corners: [[1,0,0],[1,1,0],[1,1,1],[1,0,1]],
    uv: [[0,0],[0,1],[1,1],[1,0]],
    ao: [
      [[1,-1,0],[1,0,-1],[1,-1,-1]],
      [[1,1,0],[1,0,-1],[1,1,-1]],
      [[1,1,0],[1,0,1],[1,1,1]],
      [[1,-1,0],[1,0,1],[1,-1,1]],
    ],
  },
  { // -X
    dir: [-1, 0, 0], shade: 0.62,
    corners: [[0,0,1],[0,1,1],[0,1,0],[0,0,0]],
    uv: [[0,0],[0,1],[1,1],[1,0]],
    ao: [
      [[-1,-1,0],[-1,0,1],[-1,-1,1]],
      [[-1,1,0],[-1,0,1],[-1,1,1]],
      [[-1,1,0],[-1,0,-1],[-1,1,-1]],
      [[-1,-1,0],[-1,0,-1],[-1,-1,-1]],
    ],
  },
  { // +Y (top)
    dir: [0, 1, 0], shade: 1.0,
    corners: [[0,1,0],[0,1,1],[1,1,1],[1,1,0]],
    uv: [[0,0],[1,0],[1,1],[0,1]],
    ao: [
      [[-1,1,0],[0,1,-1],[-1,1,-1]],
      [[-1,1,0],[0,1,1],[-1,1,1]],
      [[1,1,0],[0,1,1],[1,1,1]],
      [[1,1,0],[0,1,-1],[1,1,-1]],
    ],
  },
  { // -Y (bottom)
    dir: [0, -1, 0], shade: 0.5,
    corners: [[0,0,0],[1,0,0],[1,0,1],[0,0,1]],
    uv: [[0,0],[1,0],[1,1],[0,1]],
    ao: [
      [[-1,-1,0],[0,-1,-1],[-1,-1,-1]],
      [[1,-1,0],[0,-1,-1],[1,-1,-1]],
      [[1,-1,0],[0,-1,1],[1,-1,1]],
      [[-1,-1,0],[0,-1,1],[-1,-1,1]],
    ],
  },
  { // +Z
    dir: [0, 0, 1], shade: 0.8,
    corners: [[1,0,1],[1,1,1],[0,1,1],[0,0,1]],
    uv: [[0,0],[0,1],[1,1],[1,0]],
    ao: [
      [[1,0,1],[0,-1,1],[1,-1,1]],
      [[1,0,1],[0,1,1],[1,1,1]],
      [[-1,0,1],[0,1,1],[-1,1,1]],
      [[-1,0,1],[0,-1,1],[-1,-1,1]],
    ],
  },
  { // -Z
    dir: [0, 0, -1], shade: 0.8,
    corners: [[0,0,0],[0,1,0],[1,1,0],[1,0,0]],
    uv: [[0,0],[0,1],[1,1],[1,0]],
    ao: [
      [[-1,0,-1],[0,-1,-1],[-1,-1,-1]],
      [[-1,0,-1],[0,1,-1],[-1,1,-1]],
      [[1,0,-1],[0,1,-1],[1,1,-1]],
      [[1,0,-1],[0,-1,-1],[1,-1,-1]],
    ],
  },
];

function isOpaque(world, x, y, z) {
  const b = world.get(x, y, z);
  if (b === BLOCK.AIR) return false;
  if (b === BLOCK.WATER) return false;
  if (b === BLOCK.GLASS) return false;
  if (b === BLOCK.LEAVES) return false;
  return true;
}

function vertexAO(s1, s2, c) {
  if (s1 && s2) return 0;
  return 3 - (s1 + s2 + c);
}

// Decide if a face of `type` should render given neighbor block `nb`.
function faceVisible(type, nb) {
  if (nb === BLOCK.AIR) return true;
  if (nb === BLOCK.WATER) return type !== BLOCK.WATER; // solid against water: render
  if (nb === BLOCK.GLASS) return type !== BLOCK.GLASS;
  if (nb === BLOCK.LEAVES) return type !== BLOCK.LEAVES;
  return false; // opaque neighbor -> cull
}

function pushQuad(arr, pos, uv, col, face, x, y, z, tile, aoVals, shade) {
  const [u0, v0, u1, v1] = tileUV(tile);
  const c = face.corners;
  const uvf = face.uv;
  // base vertex index positions
  const verts = [];
  for (let i = 0; i < 4; i++) {
    const cx = x + c[i][0], cy = y + c[i][1], cz = z + c[i][2];
    verts.push(cx, cy, cz);
  }
  // brightness from AO
  const b = [];
  for (let i = 0; i < 4; i++) {
    const ao = aoVals[i]; // 0..3
    const br = (0.45 + 0.55 * (ao / 3)) * shade;
    b.push(br);
  }
  // flip triangulation to fix AO interpolation seam
  const flip = (aoVals[0] + aoVals[2] > aoVals[1] + aoVals[3]);
  const idx = flip ? [0, 1, 2, 0, 2, 3] : [0, 1, 3, 1, 2, 3];
  for (const i of idx) {
    pos.push(verts[i*3], verts[i*3+1], verts[i*3+2]);
    const uu = uvf[i][0] ? u1 : u0;
    const vv = uvf[i][1] ? v1 : v0;
    uv.push(uu, vv);
    col.push(b[i], b[i], b[i]);
  }
}

// Build geometry for one chunk. bx,bz = chunk origin in world coords.
export function buildChunkGeometry(world, bx, bz) {
  const pos = [], uv = [], col = [];
  const wpos = [], wuv = [], wcol = [];
  const wx0 = bx, wx1 = Math.min(bx + CHUNK, world.wx);
  const wz0 = bz, wz1 = Math.min(bz + CHUNK, world.wz);

  for (let y = 0; y < world.wy; y++) {
    for (let x = wx0; x < wx1; x++) {
      for (let z = wz0; z < wz1; z++) {
        const type = world.get(x, y, z);
        if (type === BLOCK.AIR) continue;
        const isWater = type === BLOCK.WATER;
        for (let f = 0; f < 6; f++) {
          const face = FACES[f];
          const nx = x + face.dir[0], ny = y + face.dir[1], nz = z + face.dir[2];
          const nb = world.get(nx, ny, nz);
          if (isWater) {
            // water: render face only against air (and non-water transparent)
            if (nb === BLOCK.WATER) continue;
            if (isOpaque(world, nx, ny, nz)) continue;
            // only top/sides matter; bottom rarely visible
            // AO sampling (use opaque test)
            const aoVals = [];
            for (let i = 0; i < 4; i++) {
              const s1 = isOpaque(world, x + face.ao[i][0][0], y + face.ao[i][0][1], z + face.ao[i][0][2]) ? 1 : 0;
              const s2 = isOpaque(world, x + face.ao[i][1][0], y + face.ao[i][1][1], z + face.ao[i][1][2]) ? 1 : 0;
              const c  = isOpaque(world, x + face.ao[i][2][0], y + face.ao[i][2][1], z + face.ao[i][2][2]) ? 1 : 0;
              aoVals.push(vertexAO(s1, s2, c));
            }
            // top face of water slightly lower (visual surface)
            const tile = faceTile(type, f);
            pushQuad(null, wpos, wuv, wcol, face, x, y, z, tile, aoVals, face.shade);
          } else {
            if (!faceVisible(type, nb)) continue;
            const aoVals = [];
            for (let i = 0; i < 4; i++) {
              const s1 = isOpaque(world, x + face.ao[i][0][0], y + face.ao[i][0][1], z + face.ao[i][0][2]) ? 1 : 0;
              const s2 = isOpaque(world, x + face.ao[i][1][0], y + face.ao[i][1][1], z + face.ao[i][1][2]) ? 1 : 0;
              const c  = isOpaque(world, x + face.ao[i][2][0], y + face.ao[i][2][1], z + face.ao[i][2][2]) ? 1 : 0;
              aoVals.push(vertexAO(s1, s2, c));
            }
            const tile = faceTile(type, f);
            pushQuad(null, pos, uv, col, face, x, y, z, tile, aoVals, face.shade);
          }
        }
      }
    }
  }

  const solid = pos.length ? new THREE.BufferGeometry() : null;
  if (solid) {
    solid.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    solid.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    solid.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    solid.computeVertexNormals();
  }
  const water = wpos.length ? new THREE.BufferGeometry() : null;
  if (water) {
    water.setAttribute('position', new THREE.Float32BufferAttribute(wpos, 3));
    water.setAttribute('uv', new THREE.Float32BufferAttribute(wuv, 2));
    water.setAttribute('color', new THREE.Float32BufferAttribute(wcol, 3));
    water.computeVertexNormals();
  }
  return { solid, water };
}
