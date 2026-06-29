// Animated water material: gerstner-ish sine waves, fresnel, sun specular, fog.
import * as THREE from 'three';

export function createWaterMaterial(fogColor) {
  const uniforms = {
    uTime: { value: 0 },
    uFogColor: { value: fogColor.clone() },
    uFogNear: { value: 40 },
    uFogFar: { value: 220 },
    uSunDir: { value: new THREE.Vector3(0.5, 1.0, 0.3).normalize() },
    uSunColor: { value: new THREE.Color(1.0, 0.95, 0.8) },
    uShallow: { value: new THREE.Color(0.35, 0.7, 0.85) },
    uDeep:    { value: new THREE.Color(0.03, 0.18, 0.45) },
    uOpacity: { value: 0.78 },
  };

  const vertex = /* glsl */`
    uniform float uTime;
    varying vec3 vWorldPos;
    varying vec3 vNormal;
    varying float vWave;

    float waveH(vec2 p, out vec2 deriv) {
      float A1 = 0.18, f1 = 1.7, s1 = 1.1;
      float A2 = 0.12, f2 = 2.6, s2 = -1.5;
      vec2 d1 = normalize(vec2(1.0, 0.6));
      vec2 d2 = normalize(vec2(-0.5, 1.0));
      float p1 = dot(p, d1) * f1 + uTime * s1;
      float p2 = dot(p, d2) * f2 + uTime * s2;
      float h = A1 * sin(p1) + A2 * sin(p2);
      // derivative
      deriv = A1 * cos(p1) * d1 * f1 + A2 * cos(p2) * d2 * f2;
      return h;
    }

    void main() {
      vec3 pos = position;
      vec2 xp = vec2(pos.x, pos.z);
      vec2 deriv;
      float h = waveH(xp, deriv);
      pos.y += h;
      vWave = h;
      vNormal = normalize(vec3(-deriv.x, 1.0, -deriv.y));
      vec4 wp = modelMatrix * vec4(pos, 1.0);
      vWorldPos = wp.xyz;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `;

  const fragment = /* glsl */`
    precision highp float;
    uniform vec3 uFogColor;
    uniform float uFogNear;
    uniform float uFogFar;
    uniform vec3 uSunDir;
    uniform vec3 uSunColor;
    uniform vec3 uShallow;
    uniform vec3 uDeep;
    uniform float uOpacity;
    varying vec3 vWorldPos;
    varying vec3 vNormal;
    varying float vWave;

    void main() {
      vec3 N = normalize(vNormal);
      vec3 V = normalize(cameraPosition - vWorldPos);
      float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
      // depth-ish tint by wave height
      vec3 base = mix(uDeep, uShallow, 0.5 + 0.5 * vWave + 0.35 * fres);
      // sun specular
      vec3 H = normalize(uSunDir + V);
      float spec = pow(max(dot(N, H), 0.0), 80.0);
      vec3 col = base + uSunColor * spec * 0.9;
      // subtle sparkle
      float sparkle = pow(max(dot(N, V), 0.0), 2.0);
      col += vec3(0.6, 0.7, 0.9) * sparkle * 0.05;

      float dist = length(cameraPosition - vWorldPos);
      float fog = smoothstep(uFogNear, uFogFar, dist);
      col = mix(col, uFogColor, fog);

      gl_FragColor = vec4(col, uOpacity);
      #include <colorspace_fragment>
    }
  `;

  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: vertex,
    fragmentShader: fragment,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
  });
  mat.fog = false; // handled manually
  return mat;
}
