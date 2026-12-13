import './ui/styles.css';
import { GameApp } from './app/GameApp';

function lockPlayfield(): void {
  const blockPinch = (event: Event): void => {
    event.preventDefault();
  };
  document.addEventListener('gesturestart', blockPinch, { passive: false });
  document.addEventListener('gesturechange', blockPinch, { passive: false });
  window.addEventListener(
    'touchmove',
    (event) => {
      if (event.touches.length > 1) event.preventDefault();
    },
    { passive: false },
  );
}

async function bootstrap(): Promise<void> {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  if (!canvas) {
    throw new Error('Impulse Circuit: missing #game-canvas element');
  }

  const app = new GameApp({
    canvas,
    uiRoot: document.getElementById('ui-layer'),
    touchRoot: document.getElementById('touch-layer'),
    toastRoot: document.getElementById('toast-layer'),
    debugRoot: document.getElementById('debug-drawer'),
  });

  await app.boot();
}

lockPlayfield();

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    void bootstrap();
  });
} else {
  void bootstrap();
}
