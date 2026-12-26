/** Development only: jump straight into a game. /?turns=14&seed=5&me=atlantic&at=play&scenario=powder_keg */
import { think } from './ai/think';
import { SCENARIO } from './content/scenarios';
import { apply } from './core/engine';
import type { FactionId, GameState } from './core/types';
import * as controller from './game/controller';
import * as store from './game/store';

/** Let the AI play everyone, including the player, up to a given turn. */
export function fastForward(s: GameState, turns: number) {
  while (!s.outcome && s.turn < turns) {
    if (s.event) for (let i = 0; i < 4; i++) { try { apply(s, { type: 'choose', option: i }); break; } catch { /* cannot afford it */ } }
    for (const c of think(s, s.active)) { apply(s, c); if (s.outcome) return; }
    apply(s, { type: 'pass' });
  }
  while (!s.outcome && s.active !== s.player) { for (const c of think(s, s.active)) apply(s, c); apply(s, { type: 'pass' }); }
}
export async function start() {
  const q = new URLSearchParams(location.search);
  const at = q.get('at');
  Object.assign(window, { controller, stage: controller.stage, store, fastForward });
  if (at === 'play' || q.has('turns')) {
    const sc = SCENARIO[q.get('scenario') ?? ''];
    controller.begin({ player: (q.get('me') ?? sc?.sides[0] ?? 'atlantic') as FactionId, difficulty: 'officer', seed: Number(q.get('seed') ?? 5), ...(sc ? { options: sc.options, ...(sc.powers ? { powers: sc.powers } : {}) } : {}) }, (s) => { sc?.prepare(s); fastForward(s, Number(q.get('turns') ?? 1)); });
  } else store.screen.value = (at as 'title' | 'select' | 'scenarios' | null) ?? 'title';
}
