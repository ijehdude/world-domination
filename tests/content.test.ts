import { describe, expect, it } from 'vitest';
import { ICONS } from '../src/content/icons';
import { BASICS, ITEM_IDS, ITEMS, LINES, ofLine } from '../src/content/items';
import { LEADER_IDS, LEADERS } from '../src/content/leaders';
import { fits } from '../src/core/rules';

describe('leaders', () => {
  it('have five cities each, and no name is used twice', () => {
    const all = LEADER_IDS.flatMap((id) => LEADERS[id].cities);
    for (const id of LEADER_IDS) expect(LEADERS[id].cities).toHaveLength(5);
    expect(new Set(all).size).toBe(all.length);
    for (const k of ['name', 'nation', 'color', 'land'] as const) expect(new Set(LEADER_IDS.map((id) => LEADERS[id][k])).size, k).toBe(LEADER_IDS.length);
  });
  it('have something to say on every occasion', () => {
    for (const id of LEADER_IDS) for (const [k, lines] of Object.entries(LEADERS[id].lines)) {
      expect(lines.length, `${id} ${k}`).toBeGreaterThan(0);
      for (const l of lines) { expect(l.trim(), `${id} ${k}`).toBe(l); expect(l, `${id} ${k}`).not.toMatch(/["']|\u2014|undefined/); }
    }
  });
});

describe('items', () => {
  it('have pictures, prices and a place on a shelf', () => {
    expect(LINES.flatMap((l) => ofLine(l.id)).length).toBe(ITEM_IDS.length);
    for (const id of ITEM_IDS) { const x = ITEMS[id]; expect(ICONS[x.icon], id).toBeTruthy(); expect(x.cost, id).toBeGreaterThan(0); expect(x.study, id).toBeGreaterThan(0); }
  });
  it('can all be learned, starting from what everybody knows', () => {
    const known = new Set(BASICS);
    for (let i = 0; i < ITEM_IDS.length; i++) for (const id of ITEM_IDS) if (ITEMS[id].needs === null || known.has(ITEMS[id].needs!)) known.add(id);
    expect(known.size).toBe(ITEM_IDS.length);
  });
  it('fit together: every weapon has a load it can carry, and every load a weapon', () => {
    const carriers = ITEM_IDS.filter((i) => ITEMS[i].kind === 'carrier'), loads = ITEM_IDS.filter((i) => ITEMS[i].kind === 'payload');
    for (const c of carriers) { expect(loads.some((l) => fits(c, l)), c).toBe(true); expect(ITEMS[c].shots, c).toBeGreaterThan(0); if (ITEMS[c].stoppedBy) expect(ITEMS[c].stopChance, c).toBeGreaterThan(0); }
    for (const l of loads) { expect(carriers.some((c) => fits(c, l)), l).toBe(true); expect(ITEMS[l].kills, l).toBeGreaterThan(0); }
  });
  it('get better as they get dearer', () => {
    for (const l of ['rocket', 'warhead', 'bio', 'troops', 'spy'] as const) { const a = ofLine(l); for (let i = 1; i < a.length; i++) { expect(a[i]!.cost).toBeGreaterThan(a[i - 1]!.cost); expect(a[i]!.kills ?? 1).toBeGreaterThanOrEqual(a[i - 1]!.kills ?? 1); } }
  });
});
