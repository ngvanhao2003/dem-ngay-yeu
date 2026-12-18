// Small effects using only transform and opacity (GPU-composited, no page repaints):
//   - a ripple spreading from the touch point on buttons, tabs, milestone rows and choices
//   - cards and rows below the fold rise into view as you scroll to them
//   - weak devices (<=4 cores or <=3 GB RAM, or data saver on) get a light version: a `lite` class on <html>
// Nothing runs when the user prefers reduced motion.

export function reducedMotion() {
  return typeof window === 'undefined' || typeof window.matchMedia !== 'function' || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Weak device: few CPU cores, little RAM, or the user turned on data saver. */
export function lowPower(nav = typeof navigator !== 'undefined' ? navigator : {}) {
  return (nav.hardwareConcurrency || 8) <= 4 || (nav.deviceMemory || 8) <= 3 || Boolean(nav.connection?.saveData);
}

const RIPPLE_TARGETS = '.btn, .tab, .row, .choice, .fire-btn';

function ripple(e) {
  if (e.button > 0 || reducedMotion()) return;
  const el = e.target.closest?.(RIPPLE_TARGETS);
  if (!el) return;
  const r = el.getBoundingClientRect();
  const size = Math.max(r.width, r.height) * 2.2;
  const dot = document.createElement('span');
  dot.className = 'ripple';
  dot.setAttribute('aria-hidden', 'true');
  dot.style.cssText = `width:${size}px;height:${size}px;left:${e.clientX - r.left - size / 2}px;top:${e.clientY - r.top - size / 2}px`;
  el.append(dot);
  const done = () => dot.remove();
  dot.addEventListener('animationend', done, { once: true });
  setTimeout(done, 900);
}

let installed = false;
/** Install once for the whole page. */
export function installEffects(doc = document) {
  if (installed || !doc?.documentElement) return;
  installed = true;
  if (lowPower()) doc.documentElement.classList.add('lite');
  doc.addEventListener('pointerdown', ripple, { capture: true, passive: true });
}

let observer = null;
/** Cards/rows below the screen edge: slightly hidden, rise up when scrolled to (several in a row appear one after another). */
export function reveal(root) {
  observer?.disconnect();
  observer = null;
  if (reducedMotion() || typeof IntersectionObserver !== 'function' || !root) return;
  const limit = window.innerHeight - 10;
  const items = [...root.querySelectorAll('.screen > .card, .screen > fieldset, .screen > .rows > li, .screen > form > fieldset')].filter(
    (el) => el.getBoundingClientRect().top > limit,
  );
  if (!items.length) return;
  observer = new IntersectionObserver(
    (entries) => {
      // Sort top to bottom so upper rows always appear first, even on a fast swipe.
      const shown = entries.filter((en) => en.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      shown.forEach((en, n) => {
        const el = en.target;
        observer.unobserve(el);
        el.style.transitionDelay = `${Math.min(n, 3) * 45}ms`;
        el.classList.add('in');
        const end = (ev) => {
          if (ev.target !== el || ev.propertyName !== 'transform') return;
          el.removeEventListener('transitionend', end);
          el.classList.remove('reveal', 'in');
          el.style.transitionDelay = '';
        };
        el.addEventListener('transitionend', end);
      });
    },
    { rootMargin: '0px 0px -8% 0px' },
  );
  for (const el of items) {
    el.classList.add('reveal');
    observer.observe(el);
  }
}
