import * as THREE from 'three';
import { GROUND_TEXTURES, type GroundTexture } from '@jeffscottward/katamari-schema';

export const textureIndex = (t: GroundTexture | undefined) => Math.max(0, GROUND_TEXTURES.indexOf(t ?? 'plain'));

/** Tone of each ground pattern, from the position in metres. `p` is on the ground for flat faces and on the wall for upright ones. */
const PATTERNS = /* glsl */ `
float sHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float sNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(sHash(i), sHash(i + vec2(1, 0)), f.x), mix(sHash(i + vec2(0, 1)), sHash(i + vec2(1, 1)), f.x), f.y);
}
/** Bricks or slabs of size s. shift moves every second row. Returns the tone; joints are darker or lighter by joint. */
float sSlabs(vec2 p, vec2 s, float shift, float gap, float vary, float joint) {
  vec2 q = p / s;
  q.x += shift * mod(floor(q.y), 2.0);
  vec2 c = floor(q), f = fract(q);
  vec2 edge = min(f, 1.0 - f) * s;
  float w = max(fwidth(p.x), fwidth(p.y));
  float line = 1.0 - smoothstep(gap, gap + w * 1.2, min(edge.x, edge.y));
  float seen = 1.0 - smoothstep(0.25, 0.9, w / min(s.x, s.y));
  return 1.0 + ((sHash(c) - 0.5) * vary * (1.0 - line) + joint * line) * seen;
}
float sFade(vec2 p, float size) { return 1.0 - smoothstep(0.3, 1.0, max(fwidth(p.x), fwidth(p.y)) / size); }
vec3 stagePattern(vec3 color, float kind, vec3 pos) {
  if (kind < 0.5) return color;
  vec3 n = normalize(cross(dFdx(pos), dFdy(pos)));
  vec3 a = abs(n);
  vec2 p = a.y > 0.6 ? pos.xz : a.x > a.z ? pos.zy : pos.xy;
  float t = 1.0;
  if (kind < 1.5) t = 0.94 + 0.1 * sNoise(p * 0.7) + (sHash(floor(p * 40.0)) - 0.5) * 0.12 * sFade(p, 0.025);
  else if (kind < 2.5) t = sSlabs(p, vec2(0.6, 0.6), 0.5, 0.012, 0.1, -0.2);
  else if (kind < 3.5) t = sSlabs(p, vec2(0.28, 0.14), 0.5, 0.008, 0.2, 0.22);
  else if (kind < 4.5) t = 0.86 + 0.2 * sNoise(p * 1.3) + 0.22 * (sNoise(p * vec2(26.0, 9.0)) - 0.5) * sFade(p, 0.05) + 0.1 * sNoise(p * 0.25);
  else if (kind < 5.5) t = 0.86 + 0.18 * sNoise(p * 2.1) + 0.16 * (sNoise(p * 14.0) - 0.5) * sFade(p, 0.07);
  else if (kind < 6.5) t = 0.95 + 0.08 * sNoise(p * 1.7) + 0.06 * (sHash(floor(p * 60.0)) - 0.5) * sFade(p, 0.02);
  else if (kind < 7.5) t = sSlabs(p, vec2(2.2, 0.2), 0.37, 0.008, 0.16, -0.32);
  else if (kind < 8.5) t = sSlabs(p, vec2(0.5, 0.25), 0.5, 0.01, 0.1, -0.16);
  else if (kind < 9.5) { vec2 c = floor(p / 0.5); t = (mod(c.x + c.y, 2.0) < 0.5 ? 1.05 : 0.93) * sSlabs(p, vec2(0.5), 0.0, 0.008, 0.03, -0.1); }
  else t = 0.8 + 0.34 * mix(0.5, sHash(floor(p * 11.0 + sNoise(p * 9.0))), sFade(p, 0.09));
  return color * t;
}`;

/** The one material of ground and scenery: vertex colors, plus a pattern that is computed from the position. */
export function createStageMaterial(): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aTex;\nvarying float vTex;\nvarying vec3 vPat;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTex = aTex;\nvPat = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vTex;\nvarying vec3 vPat;\n${PATTERNS}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = stagePattern(diffuseColor.rgb, vTex, vPat);');
  };
  material.customProgramCacheKey = () => 'bundlebop-stage';
  return material;
}

/** Water that glitters a little. `time` moves the ripples. */
export function createWaterMaterial(time: { value: number }): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ color: '#3fb0e6', roughness: 0.25, metalness: 0, transparent: true, opacity: 0.8 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPat;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPat = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vPat;\nuniform float uTime;\n${PATTERNS}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float ripple = sNoise(vPat.xz * 2.2 + vec2(uTime * 0.25, uTime * 0.12)) + sNoise(vPat.xz * 3.7 - vec2(uTime * 0.2, 0.0));
        diffuseColor.rgb = mix(diffuseColor.rgb * (0.9 + 0.12 * ripple), vec3(0.92, 0.98, 1.0), smoothstep(1.32, 1.42, ripple) * 0.75);`,
      );
  };
  material.customProgramCacheKey = () => 'bundlebop-water';
  return material;
}
