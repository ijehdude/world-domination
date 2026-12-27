import * as THREE from 'three';

/** One full-screen shader. */
export class Pass {
  private static geo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  private static cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  readonly mat: THREE.ShaderMaterial; private scene = new THREE.Scene();
  constructor(frag: string, uniforms: Record<string, THREE.IUniform>, extra: THREE.ShaderMaterialParameters = {}) {
    this.mat = new THREE.ShaderMaterial({ uniforms, vertexShader: 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'precision highp float; varying vec2 vUv;\n' + frag, depthTest: false, depthWrite: false, ...extra });
    const m = new THREE.Mesh(Pass.geo, this.mat); m.frustumCulled = false; this.scene.add(m);
  }
  render(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget | null) { r.setRenderTarget(target); r.render(this.scene, Pass.cam); }
}

/** HDR scene target -> multi-scale bloom -> filmic grade. */
export class PostFX {
  scene!: THREE.WebGLRenderTarget; private mips: THREE.WebGLRenderTarget[] = []; private ups: THREE.WebGLRenderTarget[] = []; private down: Pass; private up: Pass; private comp: Pass; bloom = 0.62; private w = 0; private h = 0;
  readonly look: Record<string, THREE.IUniform> = { uTime: { value: 0 }, uExposure: { value: 1.18 }, uVignette: { value: 0.42 }, uGrain: { value: 0.022 }, uAberration: { value: 0 }, uFlash: { value: 0 }, uFlashAt: { value: new THREE.Vector2(0.5, 0.5) }, uFade: { value: 1 }, uDanger: { value: 0 }, uWinter: { value: 0 }, uBloom: { value: 0.62 } };
  constructor(private samples: number, private levels = 6) {
    this.down = new Pass(`uniform sampler2D uSrc; uniform vec2 uPx; uniform float uFirst; vec3 s(vec2 o) { vec3 c = texture2D(uSrc, vUv + o * uPx).rgb; if (uFirst > 0.5) { c = min(c, vec3(24.0)); float b = max(c.r, max(c.g, c.b)); c *= smoothstep(0.62, 1.5, b); c /= 1.0 + b * 0.10; } return c; }
      void main() { vec3 a = s(vec2(-2, 2)), b = s(vec2(0, 2)), c = s(vec2(2, 2)), d = s(vec2(-2, 0)), e = s(vec2(0)), f = s(vec2(2, 0)), g = s(vec2(-2, -2)), h = s(vec2(0, -2)), i = s(vec2(2, -2)), j = s(vec2(-1, 1)), k = s(vec2(1, 1)), l = s(vec2(-1, -1)), m = s(vec2(1, -1)); gl_FragColor = vec4(e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125, 1.0); }`, { uSrc: { value: null }, uPx: { value: new THREE.Vector2() }, uFirst: { value: 0 } });
    this.up = new Pass(`uniform sampler2D uSrc, uBase; uniform vec2 uPx; uniform float uMix; void main() { vec3 c = vec3(0.0); float w[3]; w[0] = 1.0; w[1] = 2.0; w[2] = 1.0; for (int y = 0; y < 3; y++) for (int x = 0; x < 3; x++) c += texture2D(uSrc, vUv + (vec2(float(x), float(y)) - 1.0) * uPx).rgb * w[x] * w[y]; gl_FragColor = vec4(texture2D(uBase, vUv).rgb + c / 16.0 * uMix, 1.0); }`, { uSrc: { value: null }, uBase: { value: null }, uPx: { value: new THREE.Vector2() }, uMix: { value: 0.9 } });
    this.comp = new Pass(`uniform sampler2D uScene, uGlow; uniform vec2 uRes; uniform float uTime, uExposure, uVignette, uGrain, uAberration, uFlash, uFade, uDanger, uWinter, uBloom; uniform vec2 uFlashAt;
      float h(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      vec3 film(vec3 x) { x = max(x, 0.0); return clamp((x * (2.43 * x + 0.03)) / (x * (2.35 * x + 0.62) + 0.13), 0.0, 1.0); }
      void main() { vec2 c = vUv - 0.5; float r2 = dot(c, c); vec3 s; if (uAberration > 0.0005) { vec2 o = c * r2 * uAberration; s = vec3(texture2D(uScene, vUv + o).r, texture2D(uScene, vUv).g, texture2D(uScene, vUv - o).b); } else s = texture2D(uScene, vUv).rgb;
        s += texture2D(uGlow, vUv).rgb * uBloom * 0.30; s *= uExposure; if (uFlash > 0.001) { vec2 q = (vUv - uFlashAt) * vec2(uRes.x / max(uRes.y, 1.0), 1.0); float near = exp(-dot(q, q) * 9.0); s *= 1.0 + uFlash * (0.5 + 1.9 * near); s += vec3(1.0, 0.86, 0.62) * uFlash * near * 0.85; } s = film(s);
        float l = dot(s, vec3(0.2126, 0.7152, 0.0722)); s = mix(vec3(l), s, 1.10 - uWinter * 0.35); s = mix(s, s * vec3(0.94, 0.99, 1.06) + vec3(0.000, 0.003, 0.010), 1.0 - l); s = mix(s, vec3(l * 1.08, l * 0.86, l * 0.70), uWinter * 0.22);
        float v = 1.0 - uVignette * smoothstep(0.12, 0.72, r2 * 1.6); s *= v; s += vec3(0.20, 0.010, 0.004) * uDanger * smoothstep(0.20, 0.62, r2) * (0.72 + 0.28 * sin(uTime * 2.6));
        s = pow(s, vec3(1.0 / 2.2)); s += (h(gl_FragCoord.xy + fract(uTime) * 713.0) - 0.5) * uGrain * (1.0 - l * 0.6); gl_FragColor = vec4(s * uFade, 1.0); }`, { uScene: { value: null }, uGlow: { value: null }, uRes: { value: new THREE.Vector2() }, ...this.look });
  }
  resize(w: number, h: number) {
    if (w === this.w && h === this.h) return; this.w = w; this.h = h; this.disposeTargets(); (this.comp.mat.uniforms.uRes!.value as THREE.Vector2).set(w, h);
    this.scene = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: this.samples, depthBuffer: true, generateMipmaps: false }); let a = w, b = h;
    for (let i = 0; i < this.levels; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); const mk = () => new THREE.WebGLRenderTarget(a, b, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false }); this.mips.push(mk()); this.ups.push(mk()); }
  }
  render(r: THREE.WebGLRenderer) {
    let src: THREE.WebGLRenderTarget = this.scene; const d = this.down.mat.uniforms, u = this.up.mat.uniforms, c = this.comp.mat.uniforms;
    this.mips.forEach((m, i) => { d.uSrc!.value = src.texture; (d.uPx!.value as THREE.Vector2).set(1 / src.width, 1 / src.height); d.uFirst!.value = i === 0 ? 1 : 0; this.down.render(r, m); src = m; });
    for (let i = this.levels - 2; i >= 0; i--) { u.uSrc!.value = src.texture; u.uBase!.value = this.mips[i]!.texture; (u.uPx!.value as THREE.Vector2).set(1 / src.width, 1 / src.height); this.up.render(r, this.ups[i]!); src = this.ups[i]!; }
    c.uScene!.value = this.scene.texture; c.uGlow!.value = src.texture; this.comp.render(r, null);
  }
  private disposeTargets() { this.scene?.dispose(); [...this.mips, ...this.ups].forEach((t) => t.dispose()); this.mips = []; this.ups = []; }
  dispose() { this.disposeTargets(); }
}
