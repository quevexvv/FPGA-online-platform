import { useEffect, useState } from 'react';

// Интервал задаёт читатель. Он не связан с частотой ПЛИС или числом тактов в тесте.
export function useBoardPlayback(count: number, initialIndex = 0, sourceId: string | null = null) {
  const [delay, setDelay] = useState(1000);
  const [cursor, setCursor] = useState<{
    sourceId: string | null;
    index: number;
    playing: boolean;
  } | null>(null);

  const current = cursor && cursor.sourceId === sourceId && cursor.index < count ? cursor : null;
  const index = current?.index ?? initialIndex;
  const playing = !!current?.playing && index < count - 1;

  useEffect(() => {
    if (!playing) return;
    const stopWhenHidden = () => {
      if (document.hidden) setCursor({ sourceId, index, playing: false });
    };
    document.addEventListener('visibilitychange', stopWhenHidden);
    const timer = window.setTimeout(() => {
      const next = index + 1;
      setCursor({ sourceId, index: next, playing: next < count - 1 });
    }, delay);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', stopWhenHidden);
    };
  }, [count, delay, index, playing, sourceId]);

  function select(position: number) {
    if (position >= 0 && position < count) setCursor({ sourceId, index: position, playing: false });
  }

  function toggle() {
    if (count < 2) return;
    // Отчёт может открыться на ошибке в середине списка. Первый показ начинаем с начала.
    const start = !current || index === count - 1 ? 0 : index;
    setCursor({ sourceId, index: start, playing: !playing });
  }

  function pause() {
    if (playing) select(index);
  }

  return { count, index, select, playing, toggle, pause, delay, setDelay };
}

export type BoardPlayback = ReturnType<typeof useBoardPlayback>;
