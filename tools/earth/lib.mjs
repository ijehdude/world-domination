import fs from 'node:fs';
export const KM = 111.195; // km per degree of latitude
export const D2R = Math.PI / 180;
export const readJSON = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
export const lonOf = (x, W) => -180 + ((x + 0.5) * 360) / W;
export const latOf = (y, H) => 90 - ((y + 0.5) * 180) / H;
export const xOf = (lon, W) => ((lon + 180) / 360) * W - 0.5;
export const yOf = (lat, H) => ((90 - lat) / 180) * H - 0.5;
export const unit = (lat, lon) => {
  const a = lat * D2R, o = lon * D2R, c = Math.cos(a);
  return [c * Math.cos(o), c * Math.sin(o), Math.sin(a)];
};
export const arcKm = (a, b) => {
  const u = unit(a[0], a[1]), v = unit(b[0], b[1]);
  return Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1] + u[2] * v[2]))) * 6371;
};
export const polygonsOf = (g) => (!g ? [] : g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []);

/** Even-odd scanline fill of one polygon (outer ring + holes) sampled at pixel centres. */
export function fillPolygon(rings, W, H, put) {
  let lo = Infinity, hi = -Infinity;
  for (const r of rings) for (const p of r) { const y = yOf(p[1], H); if (y < lo) lo = y; if (y > hi) hi = y; }
  const y0 = Math.max(0, Math.ceil(lo)), y1 = Math.min(H - 1, Math.floor(hi));
  if (y1 < y0) return;
  const rows = Array.from({ length: y1 - y0 + 1 }, () => []);
  for (const r of rings) {
    for (let i = 0, n = r.length; i < n; i++) {
      const p = r[i], q = r[(i + 1) % n];
      let ax = xOf(p[0], W), ay = yOf(p[1], H), bx = xOf(q[0], W), by = yOf(q[1], H);
      if (ay === by) continue;
      if (ay > by) { [ax, bx] = [bx, ax]; [ay, by] = [by, ay]; }
      const s = Math.max(y0, Math.ceil(ay)), e = Math.min(y1, Math.ceil(by) - 1), k = (bx - ax) / (by - ay);
      for (let y = s; y <= e; y++) rows[y - y0].push(ax + (y - ay) * k);
    }
  }
  rows.forEach((xs, i) => {
    xs.sort((a, b) => a - b);
    const y = y0 + i;
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const a = Math.max(0, Math.ceil(xs[k])), b = Math.min(W - 1, Math.ceil(xs[k + 1]) - 1);
      for (let x = a; x <= b; x++) put(y * W + x);
    }
  });
}

/** Splat exact segment distances (km) into a field, keeping the minimum. segs = flat [lon,lat,lon,lat,...]. */
export function distanceField(segs, W, H, maxKm) {
  const out = new Float32Array(W * H).fill(maxKm);
  const pyKm = (180 / H) * KM, pxDeg = 360 / W;
  for (let i = 0; i < segs.length; i += 4) {
    const ax = segs[i], ay = segs[i + 1], bx = segs[i + 2], by = segs[i + 3];
    if (Math.abs(ax - bx) > 90) continue;
    const y0 = Math.max(0, Math.floor(yOf(Math.max(ay, by), H) - maxKm / pyKm)), y1 = Math.min(H - 1, Math.ceil(yOf(Math.min(ay, by), H) + maxKm / pyKm));
    for (let y = y0; y <= y1; y++) {
      const lat = latOf(y, H), kx = Math.max(0.02, Math.cos(lat * D2R)) * KM, rx = Math.min(W / 4, maxKm / (kx * pxDeg));
      const x0 = Math.floor(xOf(Math.min(ax, bx), W) - rx), x1 = Math.ceil(xOf(Math.max(ax, bx), W) + rx);
      const py = 0, qy = (by - ay) * KM, qx = (bx - ax) * kx, L = qx * qx + qy * qy, ry = (lat - ay) * KM;
      for (let x = x0; x <= x1; x++) {
        const rx2 = (-180 + ((x + 0.5) * 360) / W - ax) * kx;
        let t = L > 0 ? (rx2 * qx + ry * qy) / L : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const dx = rx2 - t * qx, dy = ry - t * qy, d2 = dx * dx + dy * dy, xi = ((x % W) + W) % W, k = y * W + xi;
        const cur = out[k]; if (d2 < cur * cur) out[k] = Math.sqrt(d2);
      }
      void py;
    }
  }
  return out;
}
