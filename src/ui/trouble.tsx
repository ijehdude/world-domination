import type { ComponentChildren } from 'preact';
import { useErrorBoundary } from 'preact/hooks';
import { screen } from '../game/store';
import { Btn } from './kit';

const reload = () => location.reload();

/** What the player sees when something has gone wrong: what happened, what became of their game, and a way out. */
export function Trouble({ title, text, children }: { title: string; text: string; children?: ComponentChildren }) {
  return (
    <div class="loading trouble" role="alert">
      <h1>{title}</h1>
      <p>{text}</p>
      <div><Btn big kind="gold" onClick={reload}>Try again</Btn>{children}</div>
    </div>
  );
}

/** Catches anything the interface throws, so a mistake of ours never leaves the player looking at an empty screen. */
export function Guard({ children }: { children: ComponentChildren }) {
  const [error] = useErrorBoundary((e) => {
    console.error(e);
    screen.value = 'loading'; // whatever broke must not be written over the last good save
  });
  if (error) return <Trouble title="Something broke" text="That one is our fault, not yours. Your game was saved when this turn began, and starting again will bring it back." />;
  return <>{children}</>;
}
