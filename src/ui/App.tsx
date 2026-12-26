import { useEffect } from 'preact/hooks';
import { stage } from '../game/controller';
import { PHONE, settings, SIDEWAYS } from '../game/settings';
import { busy, dark, game, mode, panel, plan, screen, sel, state, tale } from '../game/store';
import { Advisor } from './advisor';
import { LaunchCard, Planner } from './battle';
import { Comms, Offer, StoryCard } from './cards';
import { Arsenal, Chronicle, Council, Economy, Research, Shadow } from './departments';
import { Diplomacy } from './diplomacy';
import { End } from './end';
import { Hud } from './hud';
import { listen, steer } from './keys';
import { hideTip, TipLayer, useMedia } from './kit';
import { Context } from './region';
import { Loading, Scenarios, Select, Title } from './screens';
import { Codex, Menu, Replace, Saves, SettingsPanel } from './system';
import { Trouble } from './trouble';

function Panels() {
  if (state.value?.event || tale.value) return null; // the story first, the paperwork after
  switch (panel.value?.id) {
    case 'diplomacy': return <Diplomacy />;
    case 'tech': return <Research />;
    case 'economy': return <Economy />;
    case 'shadow': return <Shadow />;
    case 'arsenal': return <Arsenal />;
    case 'council': return <Council />;
    case 'chronicle': return <Chronicle />;
    case 'menu': return <Menu />;
    default: return null;
  }
}
/** Windows that work with or without a game behind them. */
function Anywhere() {
  switch (panel.value?.id) {
    case 'codex': return <Codex />;
    case 'settings': return <SettingsPanel />;
    case 'saves': return <Saves />;
    default: return null;
  }
}

export function App() {
  const at = screen.value;
  const wide = !useMedia(PHONE);
  const sideways = useMedia(SIDEWAYS);
  useEffect(listen, []);
  useEffect(() => {
    hideTip();
    const v = stage.view;
    if (!v) return;
    v.frameHook = steer;
    v.interactive = at === 'play';
    // Leave the words room: the globe moves aside for them.
    v.rig.setOffset(!wide ? 0 : at === 'title' ? -0.2 : at === 'select' ? -0.2 : at === 'scenarios' ? -0.24 : 0);
    if (at === 'title') { v.setMood('title'); v.showHomes(null); void v.rig.flyTo({ at: [18, v.rig.lon], dist: wide ? 2.15 : 2.9 }, 1.8); }
    if (at === 'select' || at === 'scenarios') v.setMood('end');
  }, [at]);
  const calm = settings.value.calm;
  useEffect(() => { if (stage.view) stage.view.rig.idleSpin = at === 'title' && !calm ? 2.4 : 0; }, [at, calm]);
  const planning = at === 'play' && !!plan.value;
  // On a phone held upright the panel steps aside while a place is being chosen.
  const sheet = at === 'play' && !!sel.value && !busy.value && (wide || sideways || mode.value.kind === 'idle');
  // Whatever is being discussed stays in the part of the screen that is not covered.
  useEffect(() => { if (at === 'play') stage.view?.rig.setOffset(sheet && sideways ? 0.17 : 0, planning ? (wide ? 0.17 : 0.26) : sheet && !wide ? 0.17 : 0); }, [planning, sheet, at, wide, sideways]);
  return (
    <>
      {at === 'loading' && <Loading />}
      {at === 'title' && <Title />}
      {at === 'select' && <Select />}
      {at === 'scenarios' && <Scenarios />}
      {at === 'play' && game.value && (
        <>
          <Hud />
          {plan.value ? <Planner /> : <Context />}
          <Comms />
          <Offer />
          <Advisor />
          <Panels />
          <StoryCard />
          <LaunchCard />
        </>
      )}
      {at === 'end' && state.value?.outcome && <End />}
      <Anywhere />
      <Replace />
      {dark.value && <Trouble title="The screen went dark" text="The browser took the graphics away and has not given them back. Your game is saved." />}
      <TipLayer />
    </>
  );
}
