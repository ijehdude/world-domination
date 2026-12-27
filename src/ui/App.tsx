import { useEffect } from 'preact/hooks';
import { backdrop, stage } from '../game/controller';
import { dark, screen, shown } from '../game/store';
import { settings } from '../game/settings';
import { Console, labelHook } from './console';
import { Drawers } from './drawers';
import { listen, steer } from './keys';
import { hideTip, TipLayer } from './kit';
import { End, Loading, Setup, Title } from './screens';
import { Trouble } from './trouble';
import { AskEnd, Call, Replace, Windows } from './windows';

export function App() {
  const at = screen.value;
  const calm = settings.value.calm;
  useEffect(listen, []);
  useEffect(() => {
    hideTip();
    const v = stage.view;
    if (!v) return;
    v.hook = (dt) => { steer(dt); labelHook.current?.(); };
    v.interactive = at === 'play';
    if (at !== 'play') v.rig.setCover({});
    if (at === 'title') backdrop();
    if (at === 'title' || at === 'end') void v.rig.goHome(at === 'end' ? 2 : 0);
  }, [at]);
  useEffect(() => { if (stage.view) stage.view.rig.spin = !calm && (at === 'title' || at === 'setup' || at === 'end') ? 0.05 : 0; }, [at, calm]);
  return (
    <>
      {at === 'loading' && <Loading />}
      {at === 'title' && <Title />}
      {at === 'setup' && <Setup />}
      {at === 'play' && shown.value && <><Console drawer={<Drawers />} /><Call /></>}
      {at === 'end' && shown.value?.outcome && <End />}
      <Windows />
      <AskEnd />
      <Replace />
      {dark.value && <Trouble title="The screen went dark" text="The browser took the graphics away and has not given them back. Your game is saved." />}
      <TipLayer />
    </>
  );
}
