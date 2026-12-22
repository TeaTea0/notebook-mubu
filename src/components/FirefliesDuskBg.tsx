import { useEffect } from 'react';
import '../themes/fireflies-bg.js';

interface FirefliesInstance {
  destroy: () => void;
}

declare global {
  interface Window {
    initFirefliesBackground?: (options: {
      preset: 'fireflies-dusk' | 'fireflies-night';
      canvasId?: string;
    }) => FirefliesInstance | null;
  }
}

export function FirefliesDuskBg() {
  useEffect(() => {
    const instance = window.initFirefliesBackground?.({
      preset: 'fireflies-dusk',
      canvasId: 'fireflyCanvas',
    });

    return () => {
      instance?.destroy();
    };
  }, []);

  return <canvas id="fireflyCanvas" aria-hidden="true" />;
}
