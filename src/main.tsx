import '@fontsource/barlow/400.css';
import '@fontsource/barlow/600.css';
import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/league-gothic/400.css';
import '@fontsource-variable/newsreader/index.css';
import '@fontsource-variable/newsreader/wght-italic.css';
import './ui/base.css';
import './ui/hud.css';
import './ui/panels.css';
import './ui/screens.css';
import './ui/small.css';
import { render, type ComponentChildren } from 'preact';
import { Studio } from './audio/audio';
import { attach } from './game/controller';
import { setSetting, settings } from './game/settings';
import { progress, screen } from './game/store';
import { WorldView } from './render/view';
import { App } from './ui/App';
import { Btn } from './ui/kit';
import { Guard, Trouble } from './ui/trouble';

const root = document.getElementById('app')!;
const show = (x: ComponentChildren) => render(<Guard>{x}</Guard>, root);

async function boot() {
  const sound = new Studio();
  show(<App />);
  const canvas = document.getElementById('world') as HTMLCanvasElement;
  let view: WorldView;
  try {
    view = await WorldView.create(canvas, settings.value.quality, (f, label) => { progress.value = { f, label }; });
  } catch (e) {
    console.error(e);
    if (!document.createElement('canvas').getContext('webgl2')) show(<Trouble title="No graphics" text="This game draws the Earth with WebGL 2, which this browser has turned off or does not have. A recent version of Safari, Chrome, Edge or Firefox will do it." />);
    else {
      show(
        <Trouble title="The planet did not load" text="Part of the Earth never arrived. Check your connection and try again. If it keeps happening, a planet with less detail is a smaller download.">
          {settings.value.quality !== 'low' && <Btn big onClick={() => { setSetting('quality', 'low'); location.reload(); }}>Use less detail</Btn>}
        </Trouble>,
      );
    }
    return;
  }
  attach(view, sound);
  sound.score('title');
  if (import.meta.env.DEV) await (await import('./dev')).start();
  else screen.value = 'title';
}
void boot();
