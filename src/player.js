// First-person player: pointer-lock look, AABB physics + collision, raycast break/place.
import * as THREE from 'three';
import { BLOCK, IS_SOLID, IS_LIQUID } from './blocks.js';

const EYE = 1.62;
const HALF = 0.3;     // half-width of player AABB
const PHEIGHT = 1.8;  // player height

export class Player {
  constructor(world, camera, domElement) {
    this.world = world;
    this.camera = camera;
    this.dom = domElement;

    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = 0;
    this.onGround = false;
    this.fly = false;
    this.sprinting = false;

    this.keys = new Set();
    this.locked = false;

    // raycast target
    this.target = null; // { x,y,z, nx,ny,nz } or null
    this.reach = 6;

    this._bind();
  }

  spawn() {
    const w = this.world;
    // find a grass/sand column near center
    const cx = (w.wx / 2) | 0, cz = (w.wz / 2) | 0;
    let sy = w.wy - 1;
    for (let y = w.wy - 1; y >= 0; y--) {
      const b = w.get(cx, y, cz);
      if (b !== BLOCK.AIR && b !== BLOCK.WATER) { sy = y; break; }
    }
    this.pos.set(cx + 0.5, sy + 1 + EYE, cz + 0.5);
    this.vel.set(0, 0, 0);
    this._applyCamera();
  }

  _bind() {
    const dom = this.dom;
    this._onKeyDown = (e) => {
      this.keys.add(e.code);
      if (e.code === 'KeyF') this.fly = !this.fly, this.vel.y = 0;
    };
    this._onKeyUp = (e) => this.keys.delete(e.code);
    this._onMove = (e) => {
      if (!this.locked) return;
      const sens = 0.0022;
      this.yaw -= e.movementX * sens;
      this.pitch -= e.movementY * sens;
      const lim = Math.PI / 2 - 0.001;
      this.pitch = Math.max(-lim, Math.min(lim, this.pitch));
    };
    this._onClick = () => { if (!this.locked) dom.requestPointerLock?.(); };
    this._onLockChange = () => {
      this.locked = (document.pointerLockElement === dom);
      window.dispatchEvent(new CustomEvent('lockchange', { detail: this.locked }));
    };
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    document.addEventListener('mousemove', this._onMove);
    dom.addEventListener('click', this._onClick);
    document.addEventListener('pointerlockchange', this._onLockChange);
  }

  direction() {
    const d = new THREE.Vector3(
      -Math.sin(this.yaw) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      -Math.cos(this.yaw) * Math.cos(this.pitch)
    );
    return d.normalize();
  }

  _applyCamera() {
    this.camera.position.copy(this.pos);
    // build rotation from yaw/pitch
    const e = new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(e);
  }

  // DDA voxel raycast: returns hit block + face normal, or null
  raycastVoxel() {
    const origin = this.pos;
    const dir = this.direction();
    let x = Math.floor(origin.x), y = Math.floor(origin.y), z = Math.floor(origin.z);
    const stepX = Math.sign(dir.x), stepY = Math.sign(dir.y), stepZ = Math.sign(dir.z);
    const tDeltaX = dir.x !== 0 ? Math.abs(1 / dir.x) : Infinity;
    const tDeltaY = dir.y !== 0 ? Math.abs(1 / dir.y) : Infinity;
    const tDeltaZ = dir.z !== 0 ? Math.abs(1 / dir.z) : Infinity;
    const distToBoundary = (o, s) => s > 0 ? (Math.floor(o) + 1 - o) : (o - Math.floor(o));
    let tMaxX = dir.x !== 0 ? distToBoundary(origin.x, stepX) * tDeltaX : Infinity;
    let tMaxY = dir.y !== 0 ? distToBoundary(origin.y, stepY) * tDeltaY : Infinity;
    let tMaxZ = dir.z !== 0 ? distToBoundary(origin.z, stepZ) * tDeltaZ : Infinity;
    let nx = 0, ny = 0, nz = 0;
    const reach = this.reach;
    let t = 0;
    while (t <= reach) {
      const b = this.world.get(x, y, z);
      if (b !== BLOCK.AIR && b !== BLOCK.WATER) {
        return { x, y, z, nx, ny, nz };
      }
      if (tMaxX < tMaxY && tMaxX < tMaxZ) {
        x += stepX; t = tMaxX; tMaxX += tDeltaX; nx = -stepX; ny = 0; nz = 0;
      } else if (tMaxY < tMaxZ) {
        y += stepY; t = tMaxY; tMaxY += tDeltaY; nx = 0; ny = -stepY; nz = 0;
      } else {
        z += stepZ; t = tMaxZ; tMaxZ += tDeltaZ; nx = 0; ny = 0; nz = -stepZ;
      }
    }
    return null;
  }

  // returns true if a solid block occupies the voxel (for collision)
  _solidAt(x, y, z) {
    const b = this.world.get(x, y, z);
    return IS_SOLID.has(b) && b !== BLOCK.WATER;
  }

  // collide AABB against voxels; move axis-by-axis
  _collide(move) {
    const w = this.world;
    const minX = this.pos.x - HALF, maxX = this.pos.x + HALF;
    const minY = this.pos.y - EYE, maxY = this.pos.y - EYE + PHEIGHT;
    const minZ = this.pos.z - HALF, maxZ = this.pos.z + HALF;

    // X axis
    if (move.x !== 0) {
      const nx = move.x > 0 ? maxX + move.x : minX + move.x;
      const bx = Math.floor(nx);
      const y0 = Math.floor(minY + 0.001), y1 = Math.floor(maxY - 0.001);
      const z0 = Math.floor(minZ + 0.001), z1 = Math.floor(maxZ - 0.001);
      let hit = false;
      for (let yy = y0; yy <= y1; yy++)
        for (let zz = z0; zz <= z1; zz++)
          if (this._solidAt(bx, yy, zz)) { hit = true; }
      if (!hit) this.pos.x += move.x;
      else this.vel.x = 0;
    }
    // Z axis
    if (move.z !== 0) {
      const nz = move.z > 0 ? maxZ + move.z : minZ + move.z;
      const bz = Math.floor(nz);
      const y0 = Math.floor(minY + 0.001), y1 = Math.floor(maxY - 0.001);
      const x0 = Math.floor(minX + 0.001), x1 = Math.floor(maxX - 0.001);
      let hit = false;
      for (let yy = y0; yy <= y1; yy++)
        for (let xx = x0; xx <= x1; xx++)
          if (this._solidAt(xx, yy, bz)) { hit = true; }
      if (!hit) this.pos.z += move.z;
      else this.vel.z = 0;
    }
    // Y axis
    this.onGround = false;
    if (move.y !== 0) {
      const ny = move.y > 0 ? maxY + move.y : minY + move.y;
      const by = Math.floor(ny);
      const x0 = Math.floor(minX + 0.001), x1 = Math.floor(maxX - 0.001);
      const z0 = Math.floor(minZ + 0.001), z1 = Math.floor(maxZ - 0.001);
      let hit = false;
      for (let xx = x0; xx <= x1; xx++)
        for (let zz = z0; zz <= z1; zz++)
          if (this._solidAt(xx, by, zz)) { hit = true; }
      if (!hit) this.pos.y += move.y;
      else {
        if (move.y < 0) this.onGround = true;
        this.vel.y = 0;
      }
    }
  }

  update(dt) {
    if (!this.locked) return;
    const k = this.keys;
    const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const wish = new THREE.Vector3();
    if (k.has('KeyW')) wish.add(forward);
    if (k.has('KeyS')) wish.sub(forward);
    if (k.has('KeyD')) wish.add(right);
    if (k.has('KeyA')) wish.sub(right);
    this.sprinting = k.has('ShiftLeft') || k.has('ShiftRight');

    const speed = this.fly ? (this.sprinting ? 22 : 12) : (this.sprinting ? 7.5 : 4.7);
    if (wish.lengthSq() > 0) wish.normalize().multiplyScalar(speed);

    if (this.fly) {
      this.vel.x = wish.x;
      this.vel.z = wish.z;
      let vy = 0;
      if (k.has('Space')) vy += 1;
      if (k.has('ControlLeft') || k.has('KeyQ')) vy -= 1; // descend
      this.vel.y = vy * (this.sprinting ? 18 : 10);
    } else {
      // ground/air accel (simple)
      this.vel.x = wish.x;
      this.vel.z = wish.z;
      // gravity
      this.vel.y -= 26 * dt;
      if (this.vel.y < -55) this.vel.y = -55;
      // jump
      if (k.has('Space') && this.onGround) {
        this.vel.y = 8.4;
        this.onGround = false;
      }
      // water buoyancy/drag
      const feetBlock = this.world.get(Math.floor(this.pos.x), Math.floor(this.pos.y - EYE + 0.2), Math.floor(this.pos.z));
      if (feetBlock === BLOCK.WATER) {
        this.vel.y = Math.max(this.vel.y, -3);
        if (k.has('Space')) this.vel.y = 4;
        this.vel.x *= 0.6; this.vel.z *= 0.6;
      }
    }

    // move with collision, axis separated
    this._collide(new THREE.Vector3(this.vel.x * dt, 0, 0));
    this._collide(new THREE.Vector3(0, this.vel.y * dt, 0));
    this._collide(new THREE.Vector3(0, 0, this.vel.z * dt));

    // keep above void
    if (this.pos.y < -20) this.spawn();

    this._applyCamera();
    this.target = this.raycastVoxel();
  }

  // Break targeted block
  breakBlock() {
    if (!this.target) return null;
    const { x, y, z } = this.target;
    const t = this.world.get(x, y, z);
    if (t === BLOCK.BEDROCK) return null;
    this.world.set(x, y, z, BLOCK.AIR);
    return { x, y, z };
  }

  // Place a block on the targeted face
  placeBlock(type) {
    if (!this.target) return null;
    const { x, y, z, nx, ny, nz } = this.target;
    const px = x + nx, py = y + ny, pz = z + nz;
    // don't place inside the player
    const minX = Math.floor(this.pos.x - HALF), maxX = Math.floor(this.pos.x + HALF);
    const minY = Math.floor(this.pos.y - EYE), maxY = Math.floor(this.pos.y - EYE + PHEIGHT);
    const minZ = Math.floor(this.pos.z - HALF), maxZ = Math.floor(this.pos.z + HALF);
    if (px >= minX && px <= maxX && py >= minY && py <= maxY && pz >= minZ && pz <= maxZ) return null;
    if (!this.world.inBounds(px, py, pz)) return null;
    if (this.world.get(px, py, pz) !== BLOCK.AIR && this.world.get(px, py, pz) !== BLOCK.WATER) return null;
    this.world.set(px, py, pz, type);
    return { x: px, y: py, z: pz };
  }
}
