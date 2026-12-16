import { useEffect } from 'react';

/**
 * Adds `is-in` to every `.cc-reveal` inside `rootRef` when it scrolls into view.
 * Elements rendered later (data that loads after mount) are picked up by a MutationObserver.
 */
export function useReveal(rootRef, deps = []) {
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    const pending = () => Array.from(root.querySelectorAll('.cc-reveal:not(.is-in):not([data-rv])'));
    if (!('IntersectionObserver' in window)) {
      const showAll = () => pending().forEach((el) => el.classList.add('is-in'));
      showAll();
      const mo = new MutationObserver(showAll);
      mo.observe(root, { childList: true, subtree: true });
      return () => mo.disconnect();
    }
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) {
          e.target.classList.add('is-in');
          io.unobserve(e.target);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -30px 0px' });
    const watch = () => pending().forEach((el) => { el.setAttribute('data-rv', ''); io.observe(el); });
    watch();
    const mo = new MutationObserver(watch);
    mo.observe(root, { childList: true, subtree: true });
    return () => { mo.disconnect(); io.disconnect(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
