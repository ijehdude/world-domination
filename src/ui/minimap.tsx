import { useEffect, useRef } from 'preact/hooks';
import { FACTION_IDS, FACTIONS } from '../content/factions';
import { BY_INDEX } from '../core/map';
import { stage } from '../game/controller';
import { state } from '../game/store';

const W = 256;
const H = 118;
const TOP = 82;
const BOTTOM = -58;
const COLORS = Object.fromEntries(FACTION_IDS.map((f) => { const n = parseInt(FACTIONS[f].color.slice(1), 16); return [f, [n >> 16, (n >> 8) & 255, n & 255]]; })) as Record<string, [number, number, number]>;

/** The whole world flat, with a mark where the camera is. Click to go there. */
export function Minimap() {
  const ref = useRef<HTMLCanvasElement>(null);
  const eye = useRef<HTMLElement>(null);
  const s = state.value;
  const sig = s ? [...Object.values(s.regions).map((r) => r.owner ?? ''), ...s.strikes.map((k) => k.target)].join() : '';
  useEffect(() => {
    const c = ref.current;
    const v = stage.view;
    if (!c || !v || !s) return;
    const g = c.getContext('2d')!;
    const img = g.createImageData(W, H);
    const { ids } = v.globe.assets;
    const iw = Math.sqrt(ids.length * 2);
    const hot = new Set(s.strikes.map((k) => k.target));
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const lat = TOP - ((y + 0.5) / H) * (TOP - BOTTOM);
      const id = BY_INDEX[ids[Math.floor(((90 - lat) / 180) * (iw / 2)) * iw + Math.floor(((x + 0.5) / W) * iw)]!];
      const r = id ? s.regions[id] : undefined;
      const k = (y * W + x) * 4;
      const col = !r ? [18, 32, 48] : hot.has(r.id) ? [255, 74, 54] : r.owner ? COLORS[r.owner]! : [92, 98, 104];
      const dim = r && !hot.has(r.id) ? 0.82 : 1;
      img.data[k] = col[0]! * dim; img.data[k + 1] = col[1]! * dim; img.data[k + 2] = col[2]! * dim; img.data[k + 3] = r ? 255 : 150;
    }
    g.putImageData(img, 0, 0);
  }, [sig]);
  useEffect(() => {
    let id = 0;
    const loop = () => {
      id = requestAnimationFrame(loop);
      const v = stage.view;
      if (!v || !eye.current) return;
      const lon = ((((v.rig.lon + 180) % 360) + 360) % 360) / 360;
      const w = Math.min(0.42, 0.05 + v.rig.dist * 0.14);
      eye.current.style.cssText = `left:${lon * 100}%;top:${((TOP - v.rig.lat) / (TOP - BOTTOM)) * 100}%;width:${w * 100}%`;
    };
    loop();
    return () => cancelAnimationFrame(id);
  }, []);
  const go = (e: { clientX: number; clientY: number; currentTarget: HTMLElement }) => {
    const r = e.currentTarget.getBoundingClientRect();
    const v = stage.view!;
    void v.rig.flyTo({ at: [TOP - ((e.clientY - r.top) / r.height) * (TOP - BOTTOM), ((e.clientX - r.left) / r.width) * 360 - 180], dist: Math.min(v.rig.dist, 1.6) }, 0.7);
  };
  return <div class="minimap" onPointerDown={go} aria-hidden="true"><canvas ref={ref} width={W} height={H} /><i ref={eye} /></div>;
}
