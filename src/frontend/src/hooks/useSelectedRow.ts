import { useEffect, useRef } from 'react';

// Двигаем только внутреннюю область таблицы. Плата и кнопки остаются на месте.
export function useSelectedRow(index: number) {
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = container.current;
    const row = box?.querySelector('tbody')?.rows[index];
    if (!box || !row || box.scrollHeight <= box.clientHeight) return;
    const bounds = box.getBoundingClientRect();
    const top = bounds.top + (box.querySelector('thead')?.offsetHeight ?? 0);
    const rect = row.getBoundingClientRect();
    if (rect.top < top) box.scrollTop += rect.top - top;
    else if (rect.bottom > bounds.bottom) box.scrollTop += rect.bottom - bounds.bottom;
  }, [index]);
  return container;
}
