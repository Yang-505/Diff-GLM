// Main: scene, sky, sun + shadows, day/night, bloom postprocessing, chunk meshes, render loop, UI.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { World, CHUNK } from './world.js';
import { buildChunkGeometry } from './mesher.js';
import { buildAtlas, T } from './textures.js';
import { BLOCK, PALETTE, faceTile } from './blocks.js';
import { createWaterMaterial } from './water.js';
import { Player } from './player.js';

// ---- config ----
const WORLD_W = 128, WORLD_H = 64, WORLD_D = 128;
const SHADOW_RADIUS = 70;

// ---- renderer ----
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
document.getElementById('app').appendChild(renderer.domElement);

// ---- scene & camera ----
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.1, 1000);

const fogColor = new THREE.Color(0x9fc4e8);
scene.fog = new THREE.Fog(fogColor, 40, 220);

// ---- texture atlas + materials ----
const { texture: atlasTexture, canvas: atlasCanvas } = buildAtlas();

const solidMaterial = new THREE.MeshLambertMaterial({
  map: atlasTexture,
  vertexColors: true,
});
const waterMaterial = createWaterMaterial(fogColor);

// ---- lights ----
const hemi = new THREE.HemisphereLight(0xbfe3ff, 0x4a5a40, 0.6);
scene.add(hemi);

const ambient = new THREE.AmbientLight(0xffffff, 0.25);
scene.add(ambient);

const sun = new THREE.DirectionalLight(0xfff2d8, 1.2);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 400;
sun.shadow.camera.left = -SHADOW_RADIUS;
sun.shadow.camera.right = SHADOW_RADIUS;
sun.shadow.camera.top = SHADOW_RADIUS;
sun.shadow.camera.bottom = -SHADOW_RADIUS;
sun.shadow.bias = -0.0008;
sun.shadow.normalBias = 0.04;
scene.add(sun);
scene.add(sun.target);

// ---- sky dome ----
const skyUniforms = {
  uTop: { value: new THREE.Color(0x2a6cd6) },
  uHorizon: { value: new THREE.Color(0xbfe0ff) },
  uBottom: { value: new THREE.Color(0x6a7a8a) },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uSunColor: { value: new THREE.Color(0xfff3c0) },
  uSunIntensity: { value: 1.0 },
};
const sky = new THREE.Mesh(
  new THREE.SphereGeometry(500, 32, 16),
  new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: /*glsl*/`
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /*glsl*/`
      precision highp float;
      varying vec3 vDir;
      uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uBottom;
      uniform vec3 uSunDir; uniform vec3 uSunColor; uniform float uSunIntensity;
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col;
        if (h > 0.0) col = mix(uHorizon, uTop, pow(h, 0.55));
        else col = mix(uHorizon, uBottom, pow(-h, 0.6));
        // sun glow + disk
        float sd = max(dot(d, normalize(uSunDir)), 0.0);
        float glow = pow(sd, 8.0) * 0.6;
        float disk = smoothstep(0.9995, 0.99975, sd) * 6.0;
        col += uSunColor * (glow + disk) * uSunIntensity;
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
  })
);
sky.frustumCulled = false;
scene.add(sky);

// ---- clouds ----
function makeCloudTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 256);
  const rnd = (() => { let s = 7; return () => { s = (s * 1664525 + 1013904223) | 0; return ((s >>> 0) / 4294967296); }; })();
  for (let i = 0; i < 26; i++) {
    const x = rnd() * 256, y = rnd() * 256, r = 18 + rnd() * 40;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(255,255,255,0.55)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
const cloudTex = makeCloudTexture();
cloudTex.repeat.set(4, 4);
const clouds = new THREE.Mesh(
  new THREE.PlaneGeometry(900, 900),
  new THREE.MeshBasicMaterial({ map: cloudTex, transparent: true, opacity: 0.75, depthWrite: false, fog: false })
);
clouds.rotation.x = -Math.PI / 2;
clouds.position.y = WORLD_H + 30;
clouds.renderOrder = -1;
scene.add(clouds);

// ---- dust particles ----
const dustCount = 1200;
const dustGeo = new THREE.BufferGeometry();
const dustPos = new Float32Array(dustCount * 3);
for (let i = 0; i < dustCount; i++) {
  dustPos[i*3] = (Math.random() - 0.5) * 160;
  dustPos[i*3+1] = Math.random() * WORLD_H;
  dustPos[i*3+2] = (Math.random() - 0.5) * 160;
}
dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({
  color: 0xffffff, size: 0.08, transparent: true, opacity: 0.5, depthWrite: false, sizeAttenuation: true, fog: true,
}));
scene.add(dust);

// ---- world + chunk meshes ----
const world = new World(WORLD_W, WORLD_H, WORLD_D, 2024);
world.generate();

const chunkMeshes = new Map(); // key "cx,cz" -> { solid, water }

function chunkKey(cx, cz) { return cx + ',' + cz; }

function buildChunkMesh(cx, cz) {
  const bx = cx * CHUNK, bz = cz * CHUNK;
  const { solid, water } = buildChunkGeometry(world, bx, bz);
  const entry = { solid: null, water: null };
  if (solid) {
    const m = new THREE.Mesh(solid, solidMaterial);
    m.castShadow = true; m.receiveShadow = true;
    m.frustumCulled = true;
    scene.add(m);
    entry.solid = m;
  }
  if (water) {
    const m = new THREE.Mesh(water, waterMaterial);
    m.renderOrder = 1;
    scene.add(m);
    entry.water = m;
  }
  return entry;
}

function rebuildChunk(cx, cz) {
  const key = chunkKey(cx, cz);
  const old = chunkMeshes.get(key);
  if (old) {
    if (old.solid) { scene.remove(old.solid); old.solid.geometry.dispose(); }
    if (old.water) { scene.remove(old.water); old.water.geometry.dispose(); }
  }
  const entry = buildChunkMesh(cx, cz);
  chunkMeshes.set(key, entry);
  return entry;
}

function affectedChunks(x, z) {
  const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK);
  const lx = x - cx * CHUNK, lz = z - cz * CHUNK;
  const set = new Set([chunkKey(cx, cz)]);
  if (lx === 0) set.add(chunkKey(cx - 1, cz));
  if (lx === CHUNK - 1) set.add(chunkKey(cx + 1, cz));
  if (lz === 0) set.add(chunkKey(cx, cz - 1));
  if (lz === CHUNK - 1) set.add(chunkKey(cx, cz + 1));
  return set;
}

function rebuildAround(x, z) {
  for (const key of affectedChunks(x, z)) {
    const [cx, cz] = key.split(',').map(Number);
    if (cx >= 0 && cz >= 0 && cx < world.chunksX && cz < world.chunksZ) {
      rebuildChunk(cx, cz);
    }
  }
}

// build all chunks
const totalChunks = world.chunksX * world.chunksZ;
let built = 0;
function buildAllSync() {
  for (let cx = 0; cx < world.chunksX; cx++) {
    for (let cz = 0; cz < world.chunksZ; cz++) {
      rebuildChunk(cx, cz);
      built++;
    }
  }
}

// ---- selection highlight ----
const highlight = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(1.002, 1.002, 1.002)),
  new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35 })
);
highlight.visible = false;
scene.add(highlight);

const placePreview = new THREE.Mesh(
  new THREE.BoxGeometry(1.0, 1.0, 1.0),
  new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.18, depthWrite: false })
);
placePreview.visible = false;
scene.add(placePreview);

// ---- player ----
const player = new Player(world, camera, renderer.domElement);
player.spawn();

// ---- hotbar UI ----
let selected = 0;
const hotbarEl = document.getElementById('hotbar');
function tileCanvasFor(tileIdx) {
  const c = document.createElement('canvas');
  c.width = c.height = 16;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const col = tileIdx % 16, row = (tileIdx / 16) | 0;
  ctx.drawImage(atlasCanvas, col * 16, row * 16, 16, 16, 0, 0, 16, 16);
  return c;
}
PALETTE.forEach((blockType, i) => {
  const slot = document.createElement('div');
  slot.className = 'slot' + (i === 0 ? ' active' : '');
  slot.dataset.index = i;
  const tileIdx = faceTile(blockType, 2); // top face
  const tc = tileCanvasFor(tileIdx);
  const wrap = document.createElement('canvas');
  // copy into slot canvas scaled
  const big = document.createElement('canvas'); big.width = big.height = 40;
  const bctx = big.getContext('2d'); bctx.imageSmoothingEnabled = false;
  bctx.drawImage(tc, 0, 0, 16, 16, 0, 0, 40, 40);
  slot.appendChild(big);
  const num = document.createElement('div'); num.className = 'num'; num.textContent = (i + 1);
  slot.appendChild(num);
  hotbarEl.appendChild(slot);
});
function setSelected(i) {
  selected = ((i % PALETTE.length) + PALETTE.length) % PALETTE.length;
  [...hotbarEl.children].forEach((el, idx) => el.classList.toggle('active', idx === selected));
}
window.addEventListener('keydown', (e) => {
  const n = parseInt(e.key, 10);
  if (n >= 1 && n <= PALETTE.length) setSelected(n - 1);
});
window.addEventListener('wheel', (e) => {
  if (!player.locked) return;
  setSelected(selected + (e.deltaY > 0 ? 1 : -1));
}, { passive: true });

// ---- break / place ----
renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());
renderer.domElement.addEventListener('mousedown', (e) => {
  if (!player.locked) return;
  if (e.button === 0) {
    const hit = player.breakBlock();
    if (hit) rebuildAround(hit.x, hit.z);
  } else if (e.button === 2) {
    const hit = player.placeBlock(PALETTE[selected]);
    if (hit) rebuildAround(hit.x, hit.z);
  }
});

// ---- overlay / pointer lock ----
const overlay = document.getElementById('overlay');
const loader = document.getElementById('loader');
window.addEventListener('lockchange', (e) => {
  overlay.style.display = e.detail ? 'none' : 'grid';
});
overlay.addEventListener('click', () => {
  renderer.domElement.requestPointerLock?.();
});
// also exit-to-pause: Esc already exits pointer lock (browser) -> overlay reappears via lockchange

// ---- day/night ----
let timeOfDay = 0.32; // 0..1
let autoCycle = true;
const sunDir = new THREE.Vector3();
const dayColor = new THREE.Color(), nightColor = new THREE.Color(), twilight = new THREE.Color();
function updateSky(dt) {
  if (autoCycle) {
    timeOfDay = (timeOfDay + dt * 0.04) % 1; // full cycle ~ 25s for demo; change 0.04 -> smaller for slower
  }
  const ang = timeOfDay * Math.PI * 2;
  const sh = Math.sin(ang); // sun height factor
  sunDir.set(Math.cos(ang), sh, 0.35).normalize();

  const dayAmount = THREE.MathUtils.smoothstep(sh, -0.12, 0.22);
  const twilightAmt = 1 - Math.min(1, Math.abs(sh) / 0.30);
  const tAmt = Math.max(0, twilightAmt) * (sh > -0.2 ? 1 : 0);

  // colors
  dayColor.set(0xbfe0ff);   // day horizon-ish
  nightColor.set(0x0a1424); // night
  twilight.set(0xff9a5a);   // sunset/orange
  const fog = nightColor.clone().lerp(dayColor, dayAmount).lerp(twilight, tAmt * 0.6);
  scene.fog.color.copy(fog);
  renderer.setClearColor(fog, 1);
  fogColor.copy(fog);
  waterMaterial.uniforms.uFogColor.value.copy(fog);

  // sky uniforms
  skyUniforms.uTop.value.copy(nightColor.clone().lerp(new THREE.Color(0x2a6cd6), dayAmount).lerp(twilight, tAmt * 0.5));
  skyUniforms.uHorizon.value.copy(fog);
  skyUniforms.uBottom.value.copy(nightColor.clone().lerp(new THREE.Color(0x6a7a8a), dayAmount));
  skyUniforms.uSunDir.value.copy(sunDir);
  skyUniforms.uSunIntensity.value = 0.4 + dayAmount * 1.0;
  skyUniforms.uSunColor.value.set(0xfff3c0).lerp(new THREE.Color(0xff8a4a), tAmt * 0.8);

  // lights
  sun.position.copy(player.pos).add(sunDir.clone().multiplyScalar(120));
  sun.target.position.copy(player.pos);
  sun.intensity = 0.05 + dayAmount * 1.35;
  const sunCol = new THREE.Color(0xfff2d8).lerp(new THREE.Color(0xff8a4a), tAmt);
  sun.color.copy(sunCol);
  hemi.intensity = 0.12 + dayAmount * 0.55;
  hemi.color.copy(new THREE.Color(0xbfe3ff).lerp(new THREE.Color(0x202a44), 1 - dayAmount));
  hemi.groundColor.copy(new THREE.Color(0x4a5a40).lerp(new THREE.Color(0x10120e), 1 - dayAmount));
  ambient.intensity = 0.10 + dayAmount * 0.18;

  // sky dome follows camera so it never parallaxes
  sky.position.copy(camera.position);
  clouds.position.x = camera.position.x;
  clouds.position.z = camera.position.z;

  // water shader sun
  waterMaterial.uniforms.uSunDir.value.copy(sunDir);
  waterMaterial.uniforms.uSunColor.value.copy(sunCol);

  // star-ish: at night darken dust? keep
}

window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyN') { timeOfDay = (timeOfDay + 0.08) % 1; }
});

// ---- postprocessing ----
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.55, 0.7, 0.85);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// ---- resize ----
window.addEventListener('resize', () => {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  composer.setSize(w, h);
  bloom.setSize(w, h);
});

// ---- HUD ----
const fpsEl = document.getElementById('fps');
const posEl = document.getElementById('pos');
const faceEl = document.getElementById('face');
let frames = 0, fpsTime = 0, fps = 0;

// ---- main loop ----
let last = performance.now() / 1000;
function animate() {
  requestAnimationFrame(animate);
  const now = performance.now() / 1000;
  let dt = now - last;
  last = now;
  if (dt > 0.05) dt = 0.05;

  player.update(dt);
  updateSky(dt);

  // water animation
  waterMaterial.uniforms.uTime.value = now;

  // clouds drift
  cloudTex.offset.x = (cloudTex.offset.x + dt * 0.004) % 1;
  cloudTex.offset.y = (cloudTex.offset.y + dt * 0.002) % 1;

  // dust drift
  const dp = dust.geometry.attributes.position.array;
  for (let i = 0; i < dustCount; i++) {
    dp[i*3] += Math.sin(now * 0.3 + i) * 0.002;
    dp[i*3+1] += dt * 0.15;
    if (dp[i*3+1] > WORLD_H) dp[i*3+1] = 0;
  }
  dust.geometry.attributes.position.needsUpdate = true;
  dust.position.set(camera.position.x - 0, 0, camera.position.z);

  // highlight
  if (player.target) {
    const t = player.target;
    highlight.position.set(t.x + 0.5, t.y + 0.5, t.z + 0.5);
    highlight.visible = true;
    placePreview.position.set(t.x + t.nx + 0.5, t.y + t.ny + 0.5, t.z + t.nz + 0.5);
    placePreview.visible = true;
  } else {
    highlight.visible = false;
    placePreview.visible = false;
  }

  // hud
  frames++; fpsTime += dt;
  if (fpsTime >= 0.5) {
    fps = Math.round(frames / fpsTime);
    frames = 0; fpsTime = 0;
    fpsEl.textContent = fps;
    posEl.textContent = `${player.pos.x.toFixed(1)}, ${player.pos.y.toFixed(1)}, ${player.pos.z.toFixed(1)}`;
    const f = player.target;
    if (f) {
      const faceName = ['',''];
      // derive face name from normal
      let n = '—';
      if (f.nx) n = f.nx > 0 ? '+X' : '-X';
      else if (f.ny) n = f.ny > 0 ? '+Y (top)' : '-Y';
      else if (f.nz) n = f.nz > 0 ? '+Z' : '-Z';
      faceEl.textContent = n;
    } else faceEl.textContent = '—';
  }

  composer.render();
}

// ---- boot ----
buildAllSync();
loader.style.display = 'none';
overlay.style.display = 'grid';
animate();
