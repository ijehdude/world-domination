/** Every sound the game can ask for. */
export type Sfx =
  | 'click' | 'open' | 'close' | 'confirm' | 'deny' | 'coin' | 'build' | 'recruit' | 'march' | 'battle' | 'boom' | 'jet' | 'naval' | 'sail' | 'launch' | 'siren' | 'nuke' | 'intercept'
  | 'lance' | 'tech' | 'annex' | 'treaty' | 'war' | 'betray' | 'revolt' | 'capture' | 'lost' | 'gavel' | 'story' | 'message' | 'defcon' | 'turn' | 'end' | 'victory' | 'defeat' | 'tick' | 'covert';
export type Score = 'title' | 'game' | 'victory' | 'defeat' | 'silent';
export interface Sound {
  play(name: Sfx, o?: { gain?: number; pan?: number; delay?: number }): void;
  score(s: Score): void;
  /** 0 is a quiet month, 1 is the last one. */
  tension(v: number): void;
  /** Pull the music down for a moment. */
  duck(seconds: number, depth?: number): void;
}
export const silence: Sound = { play() {}, score() {}, tension() {}, duck() {} };
