import * as THREE from 'three';

/** Values that change with the hour and the weather, shared by everything on the map. */
export interface Shared {
  uTime: THREE.IUniform<number>; uNight: THREE.IUniform<number>; uGrain: THREE.IUniform<THREE.Texture | null>; uSmoke: THREE.IUniform<THREE.Texture | null>;
  uSun: THREE.IUniform<THREE.Vector3>; uSunColor: THREE.IUniform<THREE.Color>; uSky: THREE.IUniform<THREE.Color>; uAir: THREE.IUniform<THREE.Color>; uDeep: THREE.IUniform<THREE.Color>; uShallow: THREE.IUniform<THREE.Color>; uCloud: THREE.IUniform<number>;
}
export const shared = (): Shared => ({
  uTime: { value: 0 }, uNight: { value: 0 }, uGrain: { value: null }, uSmoke: { value: null }, uSun: { value: new THREE.Vector3(0.4, 0.8, 0.3).normalize() }, uSunColor: { value: new THREE.Color(1, 1, 1) },
  uSky: { value: new THREE.Color(0.5, 0.7, 1) }, uAir: { value: new THREE.Color(0.5, 0.7, 1) }, uDeep: { value: new THREE.Color(0x0b4a63) }, uShallow: { value: new THREE.Color(0x2fb3b0) }, uCloud: { value: 0.35 },
});
/** Clouds are out of the picture, but their shadows drift over land and sea. */
export const CLOUD_SHADOW = /* glsl */ `float cloudShade(vec2 p) { return 1.0 - uCloud * texture2D(uGrain, p * 0.0055 + vec2(uTime * 0.0012, uTime * 0.0007)).a; }`;

/** Paint for models. `each` reads tints per instance (cities, trees); otherwise one tint for the whole thing (vehicles, flags). */
export function paint(s: Shared, o: { each?: boolean; tint?: THREE.Color; rough?: number; metal?: number; sway?: boolean } = {}): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: o.rough ?? 0.78, metalness: o.metal ?? 0.05 });
  const uTint = { value: o.tint ?? new THREE.Color(0xffffff) };
  m.userData.tint = uTint;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uTime: s.uTime, uNight: s.uNight, uGrain: s.uGrain, uCloud: s.uCloud, uTint });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec4 aPaint; ${o.each ? 'attribute vec3 aTint, aWall;' : 'uniform vec3 uTint;'} uniform float uTime; varying vec4 vPaint; varying vec3 vTint, vWall, vObj, vObjN, vPlace; varying float vSeed;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vPaint = aPaint; vTint = ${o.each ? 'aTint' : 'uTint'}; vWall = ${o.each ? 'aWall' : 'vec3(1.0)'}; vObjN = normal; vObj = position;
        #ifdef USE_INSTANCING
          vec3 spot = instanceMatrix[3].xyz; vSeed = fract(sin(dot(spot.xz, vec2(12.9898, 78.233))) * 43758.5453); vObj *= vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
          ${o.sway ? 'transformed.xz += vec2(sin(uTime * 1.3 + spot.x * 0.6), cos(uTime * 1.1 + spot.z * 0.5)) * 0.035 * max(0.0, position.y);' : ''}
        #else
          vSeed = 0.5;
        #endif`)
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvec4 place = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\nplace = instanceMatrix * place;\n#endif\nvPlace = (modelMatrix * place).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uTime, uNight, uCloud; uniform sampler2D uGrain; varying vec4 vPaint; varying vec3 vTint, vWall, vObj, vObjN, vPlace; varying float vSeed; vec3 lamp = vec3(0.0); float pane = 0.0; ${CLOUD_SHADOW}\nfloat h21(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 base = vPaint.rgb;
        if (vPaint.a > 0.0) base = mix(base, vTint * (0.35 + 0.65 * max(base.r, max(base.g, base.b))), vPaint.a);
        else if (vPaint.a < -2.5) lamp = base * (0.25 + uNight * 5.0);
        else if (vPaint.a < -1.5) {
          base *= vWall;
          if (abs(vObjN.y) < 0.5) {
            // Rows of windows, some of them lit after dark.
            vec2 w = vec2(abs(vObjN.x) > 0.5 ? vObj.z : vObj.x, vObj.y) * vec2(6.2, 5.4) + vec2(0.5, 0.22); vec2 c = floor(w), f = abs(fract(w) - 0.5);
            vec2 aa = fwidth(w) * 0.9; float far = clamp(1.3 - max(aa.x, aa.y) * 1.1, 0.0, 1.0);
            pane = (1.0 - smoothstep(0.27 - aa.x, 0.27 + aa.x, f.x)) * (1.0 - smoothstep(0.31 - aa.y, 0.31 + aa.y, f.y)) * step(0.05, vObj.y); pane = mix(0.32, pane, far);
            float on = step(0.52, h21(c + vSeed * 97.0 + floor(vObjN.x * 3.0) * 13.0)); base = mix(base, vec3(0.10, 0.15, 0.21), pane * 0.82);
            lamp = mix(vec3(1.0, 0.74, 0.40), vec3(0.75, 0.88, 1.0), step(0.86, h21(c * 1.7 + vSeed))) * pane * mix(0.45, on, far) * uNight * 1.25;
          }
        } else if (vPaint.a < -0.5) lamp = base * (0.62 + 0.38 * sin(uTime * 3.2 + vSeed * 40.0)) * 2.6;
        diffuseColor.rgb = base * cloudShade(vPlace.xz);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.18, pane * 0.8);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += lamp;');
  };
  m.customProgramCacheKey = () => `paint${o.each ? 1 : 0}${o.sway ? 1 : 0}`;
  return m;
}

/** Ground: colours are painted on the corners, detail comes from the grain. */
export function groundMaterial(s: Shared): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uTime: s.uTime, uGrain: s.uGrain, uCloud: s.uCloud, uNight: s.uNight });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vPlace, vUpN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlace = (modelMatrix * vec4(position, 1.0)).xyz; vUpN = normal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform sampler2D uGrain; uniform float uTime, uCloud, uNight; varying vec3 vPlace, vUpN; ${CLOUD_SHADOW}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float steep = 1.0 - smoothstep(0.55, 0.86, vUpN.y); vec2 side = vec2(vPlace.x + vPlace.z, vPlace.y * 2.2);
        vec4 g1 = texture2D(uGrain, vPlace.xz * 0.045), g2 = texture2D(uGrain, vPlace.xz * 0.23); vec4 gs = texture2D(uGrain, side * 0.11);
        float mottle = mix(g1.r * 0.75 + g2.g * 0.5, gs.r * 0.7 + gs.g * 0.6, steep); diffuseColor.rgb *= 0.52 + mottle * 0.78; diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))), diffuseColor.rgb, 0.8);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * (0.74 + 0.5 * smoothstep(0.35, 0.65, fract(vPlace.y * 1.15 + gs.r * 0.9))), steep * 0.75);
        // Wet and dark where the sea has been, and gone altogether under it.
        diffuseColor.rgb *= mix(0.55, 1.0, smoothstep(0.02, 0.34, vPlace.y)); diffuseColor.rgb *= cloudShade(vPlace.xz);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec2 uvn = vPlace.xz * 0.19; float e = 1.0 / 256.0; float n0 = texture2D(uGrain, uvn).g; vec3 bump = vec3(n0 - texture2D(uGrain, uvn + vec2(e, 0.0)).g, 0.0, n0 - texture2D(uGrain, uvn + vec2(0.0, e)).g);
        normal = normalize(normal + (viewMatrix * vec4(bump * 1.5, 0.0)).xyz);`);
  };
  return m;
}
