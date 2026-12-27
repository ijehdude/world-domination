import '@fontsource/barlow/400.css';
import '@fontsource/barlow/600.css';
import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/saira-stencil-one/400.css';
import '@fontsource/share-tech-mono/400.css';
import './ui/base.css';
import './ui/console.css';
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
const breathe = () => new Promise<void>((r) => { requestAnimationFrame(() => setTimeout(r)); });

async function boot() {
  const sound = new Studio();
  show(<App />);
  progress.value = { f: 0.15, label: 'Raising islands from the sea' };
  await breathe();
  try {
    const view = new WorldView(document.getElementById('world') as HTMLCanvasElement, settings.value.quality);
    attach(view, sound);
    progress.value = { f: 0.55, label: 'Polishing the red telephone' };
    await breathe();
    screen.value = 'title';
    await breathe();
    view.warm();
    view.start();
  } catch (e) {
    console.error(e);
    const none = !document.createElement('canvas').getContext('webgl2');
    show(none
      ? <Trouble title="No graphics" text="This game is drawn with WebGL 2, which this browser has turned off or does not have. A recent version of Safari, Chrome, Edge or Firefox will do it." />
      : <Trouble title="The world did not appear" text="The islands could not be drawn. Trying again usually helps. If it keeps happening, less detail asks less of the graphics.">{settings.value.quality !== 'low' && <Btn big onClick={() => { setSetting('quality', 'low'); location.reload(); }}>Use less detail</Btn>}</Trouble>);
    return;
  }
  sound.score('title');
  if (import.meta.env.DEV) (await import('./dev')).start();
}
void boot();
