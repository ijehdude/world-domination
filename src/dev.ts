import { thinkAll } from './core/ai';
import * as ai from './core/ai';
import { resolve } from './core/resolve';
import * as rules from './core/rules';
import { newGame } from './core/setup';
import type { Difficulty, LeaderId } from './core/types';
import * as controller from './game/controller';
import * as director from './game/director';
import * as saves from './game/saves';
import * as settings from './game/settings';
import * as store from './game/store';

/** Development only, and left out of the build. `?me=atlantic&turns=12&seed=3` starts a game twelve turns in, with a computer in every seat. */
export function start() {
  Object.assign(window, { store, controller, rules, saves, settings, director, ai, resolve });
  const q = new URLSearchParams(location.search);
  if (!q.has('me')) return;
  const player = q.get('me') as LeaderId;
  let g = newGame({ player, rivals: (q.get('r') ?? 'atlantic,concord,directorate,mandate,front').split(',').filter((x) => x !== player).slice(0, 4) as LeaderId[], difficulty: (q.get('level') ?? 'normal') as Difficulty, seed: Number(q.get('seed') ?? 3) });
  for (let i = 0; i < Number(q.get('turns') ?? 0) && !g.outcome; i++) { const c = rules.copy(g); g = resolve(c, thinkAll(c)).game; }
  saves.save('auto', g);
  controller.resume('auto');
}
