import { createLibraryDragVisuals } from './library-drag-visuals.mjs';

const tileSelector = '#content [data-sort-id], #content .exam-card';
const interactive = 'button, a, summary, details, input, select, textarea, [contenteditable], .action-menu';
const holdTime = 330;
const touchSlop = 9;
const springTime = 700;
const frameAt60Hz = 1000 / 60;

export function bindLibraryDrag({ identify, targets, resolve, destinations, navigate, cancelNavigation, drop }) {
  let drag;
  let suppressClickUntil = 0;

  function position(state, x, y) {
    // A steadied finger can drift a few pixels. Once it leaves the pickup
    // radius, even returning to the starting tile remains a drag.
    if (state.holdAction) {
      if (Math.hypot(x - state.startX, y - state.startY) < touchSlop) return;
      state.holdAction = null;
      state.visual?.highlight(null, state.source.hint);
    }
    if (state.x !== x || state.y !== y) state.dirty = true;
    state.x = x;
    state.y = y;
  }

  function markTargets(state) {
    state.visual.markTargets(targets(state.source));
    state.dirty = true;
    scheduleFrame(state);
  }

  function clearSpring(state) {
    clearTimeout(state.springTimer);
    state.springTimer = null;
  }

  function recheckAfterLayout(state) {
    if (state.waitingForLayout) return;
    const settled = state.visual.layoutSettled();
    if (!settled) return;
    state.waitingForLayout = true;
    settled.then(() => {
      state.waitingForLayout = false;
      if (drag === state && !state.target) scheduleFrame(state);
    });
  }

  function refreshTarget(state, hit) {
    state.dirty = false;
    const previous = state.target;
    // Only a reorder moves the placeholder to the intended destination.
    // Returning to the original slot must disarm a folder or back button.
    const onSlot = hit?.closest('.library-drag-slot');
    if (onSlot && previous?.placement) return;
    const candidate = onSlot ? null : resolve(state.source, hit, state.x, state.y);
    if (candidate?.element === previous?.element && candidate?.placement === previous?.placement) {
      if (!candidate) recheckAfterLayout(state);
      return;
    }
    state.target = candidate;
    state.visual.preview(candidate?.placement ? candidate.element : null, candidate?.placement);
    state.visual.highlight(candidate?.element, candidate?.label || state.source.hint || 'Ziehe zu einer neuen Position oder in einen Ordner.');
    clearSpring(state);
    if (!candidate) recheckAfterLayout(state);
    if (!candidate?.open) return;
    state.springTimer = setTimeout(() => {
      if (drag !== state || state.target !== candidate) return;
      // A move can arrive between the last frame and the hover timeout.
      refreshTarget(state, document.elementFromPoint(state.x, state.y));
      if (state.target !== candidate || !candidate.element.isConnected) return;
      state.visual.restore(false);
      state.target = null;
      state.navigated = navigate(state.source, candidate) || state.navigated;
      clearSpring(state);
      state.visual.preview(null);
      markTargets(state);
    }, springTime);
  }

  function edgeDelta(point, start, end) {
    const edge = Math.min(64, (end - start) / 3);
    if (point < start + edge) return -Math.min(15, (start + edge - point) * .23);
    if (point > end - edge) return Math.min(15, (point - end + edge) * .23);
    return 0;
  }

  function scroll(state, hit, now) {
    // A stationary long press picks up the tile without moving the view under the finger.
    if (state.x === state.startX && state.y === state.startY) return false;
    if (hit?.closest('#go-back.drop-allowed')) return false;
    const bar = state.bar?.contains(hit) ? state.bar : null;
    const sidebar = hit?.closest('.app-sidebar');
    let scroller = window;
    let delta;
    if (bar) {
      scroller = bar;
      const rect = bar.getBoundingClientRect();
      delta = edgeDelta(state.x, rect.left, rect.right);
    } else if (sidebar) {
      scroller = state.compactSidebar.matches ? sidebar : sidebar.querySelector('.sidebar-subjects');
      const rect = scroller.getBoundingClientRect();
      delta = edgeDelta(state.y, rect.top, rect.bottom);
    } else {
      const barTop = state.bar?.getBoundingClientRect().top || window.innerHeight;
      delta = edgeDelta(state.y, 30, barTop);
    }
    if (!delta) return false;
    // Keep the same speed across refresh rates, even when browsers round
    // each scroll to whole pixels. Cap jumps after a stalled frame.
    const continuing = state.lastScroll != null && state.scroller === scroller;
    const step = continuing ? Math.min(2, (now - state.lastScroll) / frameAt60Hz) : 1;
    const distance = delta * step + (continuing ? state.remainder : 0);
    const pixels = Math.trunc(distance);
    state.scroller = scroller;
    state.remainder = distance - pixels;
    if (!pixels) return true;
    const axis = bar ? 'scrollLeft' : scroller === window ? 'scrollY' : 'scrollTop';
    const old = scroller[axis];
    if (scroller === window) window.scrollBy(0, pixels);
    else scroller[axis] = old + pixels;
    return old !== scroller[axis];
  }

  function scheduleFrame(state) {
    if (state.holdAction || state.frame != null) return;
    state.frame = requestAnimationFrame(now => {
      state.frame = null;
      if (state !== drag) return;
      const hit = document.elementFromPoint(state.x, state.y);
      const scrolled = scroll(state, hit, now);
      state.lastScroll = scrolled ? now : null;
      refreshTarget(state, scrolled ? document.elementFromPoint(state.x, state.y) : hit);
      state.visual.move(state.x, state.y);
      if (scrolled) scheduleFrame(state);
    });
  }

  function start(state) {
    if (state !== drag) return;
    if (!state.tile.isConnected) return finish();
    clearTimeout(state.holdTimer);
    if (state.pointerType !== 'mouse') state.holdAction = state.source.onHold;
    if (state.source.menuOnly) {
      state.tile.classList.add('is-held');
      return;
    }
    state.visual = createLibraryDragVisuals(state.tile, { x: state.startX, y: state.startY });
    if (state.pointerType === 'touch') document.addEventListener('touchmove', preventScroll, { passive: false });
    if (state.holdAction) state.visual.highlight(null, 'Für Aktionen loslassen · Zum Verschieben ziehen');
    state.bar = destinations(state.source);
    state.compactSidebar = window.matchMedia('(max-height: 480px)');
    try { document.body.setPointerCapture(state.pointerId); } catch { /* Pointer may have been released. */ }
    markTargets(state);
  }

  function finish(commit = false) {
    if (!drag) return;
    const state = drag;
    drag = null;
    clearTimeout(state.holdTimer);
    clearSpring(state);
    cancelAnimationFrame(state.frame);
    if (state.pointerType === 'touch' && state.visual) document.removeEventListener('touchmove', preventScroll);
    if (state.source.menuOnly) state.tile.classList.remove('is-held');
    if (!state.visual && !state.holdAction) return;
    suppressClickUntil = performance.now() + 450;
    if (document.body.hasPointerCapture(state.pointerId)) document.body.releasePointerCapture(state.pointerId);
    state.bar?.remove();
    if (commit && state.holdAction) {
      // Restore the tile before opening its menu, without hiding it under
      // the usual landing animation. The synthetic tap stays suppressed.
      state.visual?.finish(null);
      state.holdAction({ x: state.x, y: state.y });
      return;
    }
    if (!state.visual) return;
    if (!commit || !state.target) {
      const arrival = state.navigated ? cancelNavigation(state.source) : state.tile;
      state.visual.finish(arrival || null);
      return;
    }
    drop(state.source, state.target, state.visual);
  }

  document.addEventListener('pointerdown', event => {
    if (!event.isPrimary && drag?.pointerType === event.pointerType) finish();
    if (drag || event.button !== 0 || !event.isPrimary || !(event.target instanceof Element)) return;
    suppressClickUntil = 0;
    const tile = event.target.closest(tileSelector);
    if (!tile) return;
    const control = event.target.closest(interactive);
    if (control && !control.matches('[data-organise-handle], [data-sort-handle], [data-exam-open]')) return;
    const source = identify(tile);
    if (!source || (source.menuOnly && event.pointerType === 'mouse')) return;
    const { clientX:x, clientY:y, pointerId, pointerType } = event;
    const state = { source, tile, x, y, pointerId, pointerType, startX:x, startY:y };
    drag = state;
    if (pointerType !== 'mouse') state.holdTimer = setTimeout(() => start(state), holdTime);
  });

  document.addEventListener('pointermove', event => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    const state = drag;
    position(state, event.clientX, event.clientY);
    if (state.visual) {
      if (state.dirty) scheduleFrame(state);
      return;
    }
    if (Math.hypot(state.x - state.startX, state.y - state.startY) < (state.pointerType === 'mouse' ? 7 : touchSlop)) return;
    if (state.pointerType === 'mouse') start(state);
    else finish();
  });

  function preventScroll(event) {
    if (event.cancelable) event.preventDefault();
  }

  document.addEventListener('pointerup', event => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    position(drag, event.clientX, event.clientY);
    if (drag.visual && !drag.holdAction) {
      if (drag.dirty || drag.frame != null || drag.waitingForLayout) refreshTarget(drag, document.elementFromPoint(drag.x, drag.y));
      drag.visual.move(drag.x, drag.y);
    }
    finish(true);
  });
  function refreshGeometry() {
    if (!drag?.visual) return;
    drag.dirty = true;
    scheduleFrame(drag);
  }
  window.addEventListener('scroll', refreshGeometry, { capture: true, passive: true });
  window.addEventListener('resize', () => {
    if (!drag?.visual) return;
    drag.bar ||= destinations(drag.source);
    markTargets(drag);
  }, { passive: true });
  for (const name of ['pointercancel', 'lostpointercapture']) {
    document.addEventListener(name, event => {
      if (drag?.pointerId === event.pointerId &&
        (name !== 'lostpointercapture' || event.target === document.body)) finish();
    });
  }
  document.addEventListener('click', event => {
    if (event.detail && performance.now() < suppressClickUntil) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);
  document.addEventListener('contextmenu', event => {
    if (drag?.visual || drag?.pointerType === 'touch' || drag?.pointerType === 'pen' || performance.now() < suppressClickUntil) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);
  document.addEventListener('dragstart', event => {
    if (event.target.closest(tileSelector)) event.preventDefault();
  });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !drag) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    finish();
  }, true);
  window.addEventListener('blur', () => finish());
  document.addEventListener('visibilitychange', () => { if (document.hidden) finish(); });
  return () => finish();
}
