import React, { useEffect, useState } from 'react';

const WIDTH = 260;
const SHOWN_MS = 6000;

/** Opens an element's `title` on tap, since a touch screen has no pointer to rest on it. */
export const TapTips: React.FC = () => {
  const [tip, setTip] = useState<{ text: string; left: number; top?: number; bottom?: number } | null>(null);

  useEffect(() => {
    let timer = 0;
    const close = () => setTip(null);
    const onClick = (e: MouseEvent) => {
      window.clearTimeout(timer);
      close();
      if ((e as PointerEvent).pointerType !== 'touch' || !(e.target instanceof Element)) return;
      const el = e.target.closest('[title]');
      const text = el?.getAttribute('title');
      if (!el || !text) return;
      // Anything that does something when tapped keeps doing only that, unless it is switched off
      const control = e.target.closest('button, a, input, select, label, summary, th.sortable');
      if (control && control.getAttribute('aria-disabled') !== 'true') return;
      const box = el.getBoundingClientRect();
      setTip({
        text,
        left: Math.max(8, Math.min(box.left, window.innerWidth - WIDTH - 8)),
        // Above the element when the bottom bar would cover it
        ...(box.bottom > window.innerHeight - 160 ? { bottom: window.innerHeight - box.top + 6 } : { top: box.bottom + 6 }),
      });
      timer = window.setTimeout(close, SHOWN_MS);
    };
    document.addEventListener('click', onClick);
    window.addEventListener('scroll', close, { passive: true, capture: true });
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('click', onClick);
      window.removeEventListener('scroll', close, { capture: true });
    };
  }, []);

  if (!tip) return null;
  return (
    <div className="tap-tip" role="status" style={{ left: tip.left, top: tip.top, bottom: tip.bottom, maxWidth: WIDTH }}>
      {tip.text}
    </div>
  );
};
