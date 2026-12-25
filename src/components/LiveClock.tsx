import React, { useEffect, useRef, useState } from 'react';
import { formatClock } from '../utils/livePace';

/** The game clock of a match being watched. It counts from one event to the next, second by second. */
export const LiveClock: React.FC<{
  from: number;
  to: number;
  /** Real milliseconds until the next event. */
  ms: number;
  running: boolean;
}> = ({ from, to, ms, running }) => {
  const [now, setNow] = useState(from);
  const at = useRef(from);

  useEffect(() => {
    at.current = from;
    setNow(from);
  }, [from]);

  useEffect(() => {
    // It stops a second short, so the next event's time is shown with the event
    const last = Math.max(from, to - 1);
    if (!running || ms <= 0 || last === from) return;
    const step = (to - from) / ms;
    let before = performance.now();
    const timer = window.setInterval(() => {
      const time = performance.now();
      at.current = Math.min(last, at.current + (time - before) * step);
      before = time;
      setNow(Math.floor(at.current));
    }, 40);
    return () => window.clearInterval(timer);
  }, [from, to, ms, running]);

  return <span className="live-clock">{formatClock(now)}</span>;
};
