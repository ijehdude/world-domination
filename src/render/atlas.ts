import * as THREE from 'three';
import type { FactionId } from '../content/factions';
import { ICONS, type IconName } from '../content/icons';
import { MARKS } from '../content/marks';

/** Icons, and the emblem of each power. */
export type Sign = IconName | `mark:${FactionId}`;

/** One texture of signed distances holding every letter and icon the map draws, so text stays sharp from orbit to street level. */
export interface Glyph {
  /** Texture rectangle: left, top, right, bottom. */
  uv: [number, number, number, number];
  /** Quad size and offset from the pen, in ems. */
  w: number;
  h: number;
  x: number;
  y: number;
  advance: number;
}
export type Face = 'map' | 'title';
const EM = 64;
const PAD = 10;
export const SPREAD = PAD;
const CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789.,:;!?\'’-–+×/%()& ãáéíóúñçöüÃÁÉÍÓÚ';

const INF = 1e20;
/** Exact one-dimensional squared distance transform (Felzenszwalb and Huttenlocher). */
function edt1d(g: Float64Array, off: number, stride: number, n: number, f: Float64Array, v: Uint16Array, z: Float64Array) {
  v[0] = 0;
  z[0] = -INF;
  z[1] = INF;
  f[0] = g[off]!;
  for (let q = 1, k = 0, s = 0; q < n; q++) {
    f[q] = g[off + q * stride]!;
    const q2 = q * q;
    do {
      const r = v[k]!;
      s = (f[q]! - f[r]! + q2 - r * r) / (q - r) / 2;
    } while (s <= z[k]! && --k > -1);
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = INF;
  }
  for (let q = 0, k = 0; q < n; q++) {
    while (z[k + 1]! < q) k++;
    const r = v[k]!;
    g[off + q * stride] = f[r]! + (q - r) * (q - r);
  }
}
function edt(g: Float64Array, w: number, h: number, f: Float64Array, v: Uint16Array, z: Float64Array) {
  for (let x = 0; x < w; x++) edt1d(g, x, w, h, f, v, z);
  for (let y = 0; y < h; y++) edt1d(g, y * w, 1, w, f, v, z);
}

export class Atlas {
  readonly texture: THREE.DataTexture;
  private glyphs: Record<Face, Map<string, Glyph>> = { map: new Map(), title: new Map() };
  private icons = new Map<string, Glyph>();
  /** The page's fonts must be loaded first. */
  constructor(fonts: Record<Face, string>) {
    const W = 2048;
    const H = 1024;
    const px = new Uint8Array(W * H);
    const cell = EM * 2 + PAD * 2;
    const cv = document.createElement('canvas');
    cv.width = cv.height = cell;
    const c = cv.getContext('2d', { willReadFrequently: true })!;
    const f = new Float64Array(cell + 1);
    const z = new Float64Array(cell + 2);
    const v = new Uint16Array(cell + 1);
    let penX = 0;
    let penY = 0;
    let row = 0;

    const place = (w: number, h: number, draw: () => void): [number, number, number, number] => {
      if (penX + w > W) {
        penX = 0;
        penY += row;
        row = 0;
      }
      c.clearRect(0, 0, cell, cell);
      draw();
      const img = c.getImageData(0, 0, w, h).data;
      const out = new Float64Array(w * h);
      const inn = new Float64Array(w * h);
      for (let i = 0; i < w * h; i++) {
        const a = img[i * 4 + 3]! / 255;
        out[i] = a === 1 ? 0 : a === 0 ? INF : Math.max(0, 0.5 - a) ** 2;
        inn[i] = a === 1 ? INF : a === 0 ? 0 : Math.max(0, a - 0.5) ** 2;
      }
      edt(out, w, h, f, v, z);
      edt(inn, w, h, f, v, z);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const d = Math.sqrt(out[y * w + x]!) - Math.sqrt(inn[y * w + x]!);
        px[(penY + y) * W + penX + x] = Math.max(0, Math.min(255, Math.round(255 * (0.5 - d / (2 * SPREAD)))));
      }
      const uv: [number, number, number, number] = [penX / W, penY / H, (penX + w) / W, (penY + h) / H];
      penX += w;
      row = Math.max(row, h);
      return uv;
    };

    c.fillStyle = '#fff';
    c.textBaseline = 'alphabetic';
    for (const face of ['map', 'title'] as Face[]) {
      for (const ch of face === 'title' ? CHARS.replace(/[a-zãáéíóúñçöü;%()&]/g, '') : CHARS) {
        c.font = `${fonts[face].replace('{px}', String(EM))}`;
        const m = c.measureText(ch);
        const l = Math.ceil(m.actualBoundingBoxLeft);
        const w = Math.max(1, Math.ceil(m.actualBoundingBoxRight) + l) + PAD * 2;
        const up = Math.ceil(m.actualBoundingBoxAscent);
        const h = Math.max(1, up + Math.ceil(m.actualBoundingBoxDescent)) + PAD * 2;
        const blank = ch === ' ';
        const uv = blank ? ([0, 0, 0, 0] as Glyph['uv']) : place(w, h, () => c.fillText(ch, PAD + l, PAD + up));
        this.glyphs[face].set(ch, { uv, w: blank ? 0 : w / EM, h: blank ? 0 : h / EM, x: (-l - PAD) / EM, y: (up + PAD) / EM, advance: m.width / EM });
      }
    }
    const s = EM + PAD * 2;
    const signs: [string, string, number][] = [...Object.entries(ICONS).map(([n, d]) => [n, d, 24] as [string, string, number]), ...Object.entries(MARKS).map(([n, d]) => [`mark:${n}`, d, 48] as [string, string, number])];
    for (const [name, d, grid] of signs) {
      const path = new Path2D(d);
      const uv = place(s, s, () => {
        c.save();
        c.translate(PAD, PAD);
        c.scale(EM / grid, EM / grid);
        c.fill(path, 'evenodd');
        c.restore();
      });
      this.icons.set(name, { uv, w: s / EM, h: s / EM, x: 0, y: 0, advance: 1 });
    }
    if (penY + row > H) throw new Error('glyph atlas overflow');
    this.texture = new THREE.DataTexture(px, W, H, THREE.RedFormat, THREE.UnsignedByteType);
    this.texture.minFilter = THREE.LinearMipmapLinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.generateMipmaps = true;
    this.texture.anisotropy = 4;
    this.texture.unpackAlignment = 1;
    this.texture.needsUpdate = true;
  }
  icon(name: Sign): Glyph {
    return this.icons.get(name)!;
  }
  glyph(face: Face, ch: string): Glyph {
    return this.glyphs[face].get(ch) ?? this.glyphs[face].get('?')!;
  }
  measure(face: Face, text: string, tracking = 0): number {
    let w = 0;
    for (const ch of text) w += this.glyph(face, ch).advance + tracking;
    return w - tracking;
  }
}
