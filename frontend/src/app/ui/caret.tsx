import { useEffect, useRef } from 'react';

/** The caret of a writing program, for the field right before it: as tall as the line, and it
 *  glides along with the text instead of jumping. */
export function Caret() {
  const bar = useRef<HTMLElement>(null);
  const ruler = useRef<HTMLSpanElement>(null);
  const wake = useRef<() => void>(undefined);
  useEffect(() => {
    const el = bar.current;
    const field = el?.previousElementSibling;
    if (!el || !(field instanceof HTMLInputElement)) return undefined;
    const span = document.createRange();
    let raf = 0;
    let arrived = true;
    const place = () => {
      raf = 0;
      if (!ruler.current) return;
      const { selectionStart: from, selectionEnd: to, value, type } = field;
      const before = value.slice(0, to ?? undefined);
      const dots = type === 'password';
      ruler.current.textContent = dots ? '•'.repeat(before.length) : before;
      ruler.current.classList.toggle('dots', dots);
      // The ruler itself is no wider than nothing, or a long line would widen the page.
      span.selectNodeContents(ruler.current);
      const { width } = span.getBoundingClientRect();
      // Not clientWidth: browsers disagree on whether the padding of a field is in it.
      const { paddingInlineEnd } = getComputedStyle(field);
      const room = field.getBoundingClientRect().width - parseFloat(paddingInlineEnd);
      const seen = (x: number) => x >= 0 && x <= room + 1;
      // A long line is not scrolled to its caret by the browser when the page puts it there.
      if (arrived && !seen(width - field.scrollLeft)) field.scrollLeft = width - room;
      arrived = false;
      const x = width - field.scrollLeft;
      el.style.translate = `${Math.min(x, room)}px`;
      el.classList.toggle('none', from !== to || !seen(x));
      el.classList.toggle('still', !document.hasFocus());
      // It only starts to blink once nobody is writing.
      for (const one of el.getAnimations()) if (one instanceof CSSAnimation) one.currentTime = 0;
    };
    const soon = (e?: Event) => {
      arrived ||= e?.type === 'focus' && e.target === field;
      raf ||= requestAnimationFrame(place);
    };
    wake.current = soon;
    const heard: [EventTarget, string][] = [
      [field, 'input'],
      [field, 'focus'],
      [field, 'scroll'],
      [document, 'selectionchange'],
      [document.fonts, 'loadingdone'],
      [window, 'focus'],
      [window, 'blur'],
    ];
    for (const [who, what] of heard) who?.addEventListener(what, soon);
    // In a narrow window the text is smaller, and it is cut off somewhere else.
    const size = new ResizeObserver(() => soon());
    size.observe(field);
    return () => {
      cancelAnimationFrame(raf);
      size.disconnect();
      for (const [who, what] of heard) who?.removeEventListener(what, soon);
    };
  }, []);
  // The page writes into the field as well: it empties a password that was wrong.
  useEffect(() => wake.current?.());
  return (
    <>
      <i ref={bar} className="caret" aria-hidden="true" />
      <span ref={ruler} className="ruler" aria-hidden="true" />
    </>
  );
}
