import { useEffect } from 'preact/hooks';

const CAN = 'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), summary, [tabindex]';

/** When the focused control goes away, moves focus to the closest thing still on screen, so keyboard users keep their place. */
export function useKeepFocus() {
  useEffect(() => {
    let last = null, around = [];
    const remember = (e) => { last = e.target; around = []; for (let n = last.parentElement; n && n !== document.body; n = n.parentElement) around.push(n); };
    // A click on empty space gives focus up on purpose.
    const forget = (e) => { if (!e.target.closest?.(`label, ${CAN}`)) last = null; };
    const check = () => {
      if (!last || document.activeElement !== document.body || (last.isConnected && !last.disabled)) return;
      for (const box of around) if (box.isConnected) {
        const next = box.querySelector('[data-focus]') ?? (box.tagName === 'MAIN' ? box : box.querySelector(CAN));
        if (next) { next.focus({ preventScroll: true }); return; }
      }
    };
    const watch = new MutationObserver(check);
    document.addEventListener('focusin', remember); document.addEventListener('pointerdown', forget);
    watch.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled'] });
    return () => { watch.disconnect(); document.removeEventListener('focusin', remember); document.removeEventListener('pointerdown', forget); };
  }, []);
}
