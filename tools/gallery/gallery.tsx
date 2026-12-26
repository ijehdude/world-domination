/** Development page for artwork: /tools/gallery/index.html?show=icons | portraits | moods | art */
import { render } from 'preact';
import { FACTION_IDS, FACTIONS } from '../../src/content/factions';
import { ICONS } from '../../src/content/icons';
import { Art, ART_NAMES } from '../../src/ui/illustrations';
import { Emblem, Portrait, type Mood } from '../../src/ui/portraits';

const show = new URLSearchParams(location.search).get('show') ?? 'icons';
const Icon = ({ d, s, c }: { d: string; s: number; c: string }) => <svg width={s} height={s} viewBox="0 0 24 24" style={{ display: 'block' }}><path d={d} fill={c} fill-rule="evenodd" /></svg>;
const Icons = () => (
  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(12, 1fr)', gap: 6, padding: 12 }}>
    {Object.entries(ICONS).map(([k, d]) => (
      <div key={k} style={{ background: '#1a212c', padding: 8, display: 'grid', placeItems: 'center', gap: 6 }}>
        <Icon d={d} s={48} c="#efe9dc" />
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}><Icon d={d} s={18} c="#e8b44a" /><Icon d={d} s={13} c="#9cc4ff" /></div>
        <span>{k}</span>
      </div>
    ))}
  </div>
);
const Portraits = () => (
  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, padding: 10 }}>
    {FACTION_IDS.map((f) => (
      <div key={f} style={{ position: 'relative' }}>
        <Portrait of={f} />
        <div style={{ position: 'absolute', left: 10, bottom: 8, display: 'flex', gap: 8, alignItems: 'center', color: FACTIONS[f].color }}><span style={{ width: 30 }}><Emblem of={f} /></span><b style={{ color: '#fff' }}>{FACTIONS[f].leader}</b></div>
      </div>
    ))}
  </div>
);
const Moods = () => (
  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)', gap: 6, padding: 8 }}>
    {FACTION_IDS.flatMap((f) => (['calm', 'pleased', 'angry', 'afraid'] as Mood[]).map((m) => <Portrait key={f + m} of={f} mood={m} bust />))}
  </div>
);
const Scenes = () => (
  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, padding: 8 }}>
    {ART_NAMES.map((a) => <div key={a}><Art name={a} /><span>{a}</span></div>)}
  </div>
);
render(show === 'art' ? <Scenes /> : show === 'portraits' ? <Portraits /> : show === 'moods' ? <Moods /> : <Icons />, document.getElementById('app')!);
