// Transient feedback never owns app state. Put the new value in the DOM first.
// Track only our own effects so card flips, sorting and focus keep their lifecycles.
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const active = new Map();
const easeOut = 'cubic-bezier(.22,.72,.26,1)';
const spring = 'cubic-bezier(.24,1.38,.35,1)';
export const motion = Object.freeze({
  state: 165, switch: 210, page: 230, shared: 285, settle: 260, changed: 1100,
  easeOut, spring, decelerate: 'cubic-bezier(.2,.83,.27,1)'
});

export function stopMotion(element) {
  const previous = active.get(element);
  if (!previous) return;
  active.delete(element);
  previous.cancel();
}

export function allowsMotion() {
  return !reduced.matches && !globalThis.document?.hidden && typeof globalThis.Element?.prototype.animate === 'function';
}

export function play(element, frames, duration, easing = easeOut, cleanup, delay = 0) {
  stopMotion(element);
  if (reduced.matches || globalThis.document?.hidden || !element.animate || !element.isConnected) {
    cleanup?.();
    return;
  }
  const animation = element.animate(frames, { duration, easing, delay, fill: 'backwards' });
  active.set(element, animation);
  const settle = () => {
    if (active.get(element) !== animation) return;
    active.delete(element);
    cleanup?.();
  };
  animation.finished.then(settle, settle);
}

function cancelInvisibleEffects() {
  if (!reduced.matches && !globalThis.document?.hidden) return;
  for (const effect of active.values()) effect.cancel();
}
reduced.addEventListener('change', cancelInvisibleEffects);
globalThis.document?.addEventListener('visibilitychange', cancelInvisibleEffects);

export function swapText(element, next) {
  const previous = element.textContent;
  if (previous === next) return;
  element.textContent = next;
  if (previous && next) play(element, [
    { opacity: .48, translate: '0 3px' }, { opacity: 1, translate: '0 0' }
  ], motion.state);
}

export function updateCount(element, value, animate = true) {
  const previous = element.textContent;
  if (previous === String(value)) return;
  element.textContent = String(value);
  if (!previous || !animate) return stopMotion(element);
  play(element, [
    { scale: '.85', opacity: .65 },
    { scale: '1.1', opacity: 1, offset: .42 },
    { scale: '1', opacity: 1 }
  ], motion.settle, easeOut);
}

export function shake(element) {
  play(element, { translate: ['0', '-3px', '2.5px', '-1.5px', '1px', '0'] }, 260, 'ease-in-out');
}

export function dismissToast(element, remove) {
  play(element, [{ opacity: 1, translate: '0 0' }, { opacity: 0, translate: '0 6px' }],
    130, 'ease-in', remove);
}

export function bindControlFeedback(root) {
  root.addEventListener('change', ({ target }) => {
    if (!target.matches('input[type="checkbox"]:enabled:not([role="switch"])')) return;
    if (target.checked) play(target, [{ scale: '.72' }, { scale: '1' }], motion.settle, spring);
    else stopMotion(target);
  });
  // A single form submission can report many missing fields at once.
  root.addEventListener('invalid', ({ target }) => {
    if (target.form?.querySelector('input:invalid, textarea:invalid, select:invalid') === target) shake(target);
  }, true);
}

// The input and the results clear synchronously. Only its old ink fades away.
export function dissolveSearch(input, previous) {
  const pending = input.parentElement.querySelector('.search-ink');
  if (pending) {
    stopMotion(pending);
    pending.remove();
  }
  if (input.value || !previous || reduced.matches || !input.animate) return;
  const ghost = document.createElement('span');
  ghost.className = 'search-ink';
  ghost.setAttribute('aria-hidden', 'true');
  ghost.textContent = previous;
  ghost.style.left = input.offsetLeft + 'px';
  ghost.style.width = input.offsetWidth + 'px';
  const scroll = input.scrollLeft;
  input.after(ghost);
  if (scroll) ghost.scrollLeft = scroll;
  play(ghost, [
    { opacity: .9, translate: '0 0' },
    { opacity: 0, translate: '0 -3px' }
  ], 155, easeOut, () => ghost.remove());
}

// A quiet wash behind the finished result. It fades in place and removes itself.
export function celebrate(anchor, { compact = false } = {}) {
  if (reduced.matches || !anchor.animate || matchMedia('(forced-colors: active)').matches) return;
  const burst = document.createElement('span');
  burst.className = 'completion-burst';
  burst.setAttribute('aria-hidden', 'true');
  anchor.append(burst);
  play(burst, [{ opacity: 0 }, { opacity: .16, offset: .3 }, { opacity: 0 }],
    compact ? 480 : 740, 'ease-in-out', () => burst.remove());
}
