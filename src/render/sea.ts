import * as THREE from 'three';
import { REACH } from './islands';
import { CLOUD_SHADOW, type Shared } from './materials';

/** The sea: colour by depth, surf where it meets the land, two sizes of wave and the sun on all of it. */
export class Sea {
  readonly mesh: THREE.Mesh;
  private readonly mat: THREE.ShaderMaterial;
  constructor(s: Shared) {
    this.mat = new THREE.ShaderMaterial({
      uniforms: { ...s, uDepth: { value: null as THREE.Texture | null }, uFocus: { value: 230 } },
      vertexShader: 'varying vec3 vP; void main() { vP = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0); }',
      fragmentShader: /* glsl */ `
        precision highp float; uniform sampler2D uDepth, uGrain; uniform float uTime, uNight, uCloud, uFocus; uniform vec3 uSun, uSunColor, uAir, uDeep, uShallow; varying vec3 vP; ${CLOUD_SHADOW}
        vec2 slope(vec2 p, float e) { float a = texture2D(uGrain, p).b; return vec2(a - texture2D(uGrain, p + vec2(e, 0.0)).b, a - texture2D(uGrain, p + vec2(0.0, e)).b); }
        void main() {
          vec2 p = vP.xz; vec2 uv = p / ${(REACH * 2).toFixed(1)} + 0.5; float inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
          float h = mix(0.0, texture2D(uDepth, uv).r, inside) * 8.0 - 7.0; float deep = clamp(-h / 6.5, 0.0, 1.0); float t = uTime; float away = length(cameraPosition - vP);
          vec2 n = slope(p * 0.030 + vec2(t * 0.0045, t * 0.0030), 0.004) * 1.5 + slope(p * 0.085 - vec2(t * 0.0080, -t * 0.0060), 0.004) * 1.1 + slope(p * 0.27 + vec2(-t * 0.016, t * 0.012), 0.004) * 0.8 * smoothstep(220.0, 60.0, away);
          vec3 N = normalize(vec3(n.x * 3.2, 1.0, n.y * 3.2)), V = normalize(cameraPosition - vP);
          vec3 body = mix(uShallow, uDeep, pow(deep, 0.62)); body = mix(body, body * 1.35 + vec3(0.03, 0.05, 0.04), (1.0 - deep) * 0.35 * texture2D(uGrain, p * 0.06).r);
          float light = mix(1.0, 0.16, uNight); body *= light * (0.80 + 0.25 * max(0.0, dot(N, uSun)));
          float fres = 0.03 + 0.97 * pow(1.0 - max(dot(N, V), 0.0), 5.0); vec3 R = reflect(-V, N); vec3 sky = mix(uAir * 1.15, uAir * 0.55, clamp(R.y, 0.0, 1.0)); vec3 c = mix(body, sky, clamp(fres * 0.9 + 0.06, 0.0, 1.0));
          float sp = pow(max(dot(R, uSun), 0.0), 260.0) * 7.0 + pow(max(dot(R, uSun), 0.0), 40.0) * 0.16; float shade = cloudShade(p); c += uSunColor * sp * smoothstep(0.75, 1.0, shade); c *= mix(0.8, 1.0, shade);
          // Surf: two lines that walk up the beach, broken up by noise.
          float g = texture2D(uGrain, p * 0.16 + vec2(t * 0.006)).g; float shore = -h; float line = 0.0;
          for (int i = 0; i < 2; i++) { float k = fract(t * 0.075 + float(i) * 0.5 + texture2D(uGrain, p * 0.02).r * 1.5); float at = mix(1.9, 0.0, k); line += smoothstep(0.24, 0.0, abs(shore - at)) * smoothstep(0.0, 0.25, k) * (1.0 - k * 0.45); }
          float foam = clamp(line * smoothstep(0.35, 0.62, g) * 1.25 + smoothstep(0.30, 0.0, shore) * (0.45 + 0.55 * g), 0.0, 1.0) * inside;
          foam = max(foam, smoothstep(0.66, 0.78, texture2D(uGrain, p * 0.05 + vec2(t * 0.003, -t * 0.002)).b) * smoothstep(0.5, 0.75, g) * 0.35);
          c = mix(c, vec3(0.93, 0.97, 1.0) * light * (0.55 + 0.45 * uSunColor), foam * 0.85);
          float haze = smoothstep(1.12, 2.9, away / uFocus); c = mix(c, uAir * 0.8, haze); gl_FragColor = vec4(c, 1.0);
        }`,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600, 1, 1).rotateX(-Math.PI / 2), this.mat);
    this.mesh.renderOrder = -1;
  }
  /** Haze is measured from where the camera is looking, so pulling back does not wash the sea out. */
  set focus(d: number) { this.mat.uniforms.uFocus!.value = d; }
  setDepth(t: THREE.Texture) { this.mat.uniforms.uDepth!.value?.dispose(); this.mat.uniforms.uDepth!.value = t; }
}
