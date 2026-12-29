import { useEffect, useRef, useState } from 'preact/hooks';

/** Draws only the rows near the screen. Pass `box` when the list scrolls inside its own panel instead of the page. */
export function useRows(count, height, box, extra = 8) {
  const ref = useRef(null);
  const [[start, end], setRange] = useState([0, 30]);
  useEffect(() => {
    const panel = box?.current, target = panel ?? window;
    const measure = () => {
      if (!ref.current) return;
      const top = (panel ? panel.getBoundingClientRect().top : 0) - ref.current.getBoundingClientRect().top;
      const s = Math.min(Math.max(0, Math.floor(top / height) - extra), Math.max(0, count - 1)), e = Math.min(count, Math.ceil((top + (panel?.clientHeight ?? innerHeight)) / height) + extra);
      setRange((old) => (old[0] === s && old[1] === e ? old : [s, e]));
    };
    measure();
    target.addEventListener('scroll', measure, { passive: true });
    addEventListener('resize', measure);
    return () => { target.removeEventListener('scroll', measure); removeEventListener('resize', measure); };
  }, [count, height, box, extra]);
  return { ref, start, end: Math.min(end, count) };
}
