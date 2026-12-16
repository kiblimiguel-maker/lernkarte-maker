import assert from 'node:assert/strict';
import { createLibraryDragVisuals } from './library-drag-visuals.mjs';

const preferenceListeners = new Set();
const animations = [];
let measuringPickup = false;
const motionPreference = {
  matches: false,
  addEventListener(type, listener) { preferenceListeners.add(listener); },
  removeEventListener(type, listener) { preferenceListeners.delete(listener); }
};

class TestElement {
  constructor() {
    this.children = [];
    this.dataset = {};
    this.style = {};
    const classes = new Set();
    this.classList = {
      add(...names) { names.forEach(name => classes.add(name)); },
      remove(...names) { names.forEach(name => classes.delete(name)); },
      contains(name) { return classes.has(name); }
    };
  }
  get isConnected() { return this === body || Boolean(this.parentElement?.isConnected); }
  get firstElementChild() { return this.children[0]; }
  get nextElementSibling() {
    const siblings = this.parentElement?.children || [];
    return siblings[siblings.indexOf(this) + 1] || null;
  }
  getBoundingClientRect() {
    // A pressed source must be measured only after drag styling takes over.
    if (this === source && measuringPickup) assert.equal(body.classList.contains('is-organising'), true);
    return { left: 10, top: 10, width: 180, height: 100, right: 190, bottom: 110 };
  }
  append(...children) { children.forEach(child => this.insertBefore(child, null)); }
  insertBefore(child, anchor) {
    child.remove();
    const index = anchor ? this.children.indexOf(anchor) : this.children.length;
    this.children.splice(index, 0, child);
    child.parentElement = this;
  }
  remove() {
    if (!this.parentElement) return;
    const siblings = this.parentElement.children;
    siblings.splice(siblings.indexOf(this), 1);
    this.parentElement = null;
  }
  cloneNode() { return new TestElement(); }
  querySelectorAll() { return []; }
  getAttributeNames() { return []; }
  setAttribute() {}
  removeAttribute() {}
  hasAttribute() { return false; }
  animate(keyframes, options) {
    let resolve;
    const animation = {
      canceled: false,
      options,
      finished: new Promise(done => { resolve = done; }),
      cancel() { this.canceled = true; resolve(); }
    };
    animations.push(animation);
    return animation;
  }
}

const body = new TestElement();
const source = new TestElement();
source.dataset = { sortType: 'set', sortId: 'original' };
body.append(source);
globalThis.document = { body, createElement: () => new TestElement() };
globalThis.window = { innerWidth: 900, innerHeight: 700, matchMedia: () => motionPreference };
let tokens = {};
globalThis.getComputedStyle = () => ({ getPropertyValue: name => tokens[name] || 'ease-out', transform: 'scale(1.018)' });

function setReducedMotion(value) {
  motionPreference.matches = value;
  for (const listener of [...preferenceListeners]) listener();
}

function pickup() {
  measuringPickup = true;
  const visual = createLibraryDragVisuals(source, { x: 30, y: 30 });
  measuringPickup = false;
  return visual;
}

let visual = pickup();
const activeGhost = body.children.find(child => child.className === 'library-drag-ghost');
assert.equal(preferenceListeners.size, 1);
assert.equal(animations.length, 1, 'pickup starts one visual effect');
assert.equal(animations[0].options.duration, 110, 'missing or invalid duration tokens use the pickup fallback');
setReducedMotion(true);
assert.equal(animations[0].canceled, true, 'changing the system preference cancels current pickup');
assert.equal(activeGhost.isConnected, true, 'the held tile remains directly draggable');
visual.move(120, 160);
assert.equal(activeGhost.style.transform, 'translate3d(100px, 140px, 0)');
visual.finish(source);
assert.equal(activeGhost.isConnected, false, 'reduced-motion release requires no landing frame');
assert.equal(preferenceListeners.size, 0);

setReducedMotion(false);
visual = pickup();
visual.finish(source);
assert.equal(source.classList.contains('library-drag-arrival'), true);
setReducedMotion(true);
assert.equal(source.classList.contains('library-drag-arrival'), false, 'the real tile becomes visible immediately');
assert.equal(body.children.some(child => child.className === 'library-drag-ghost'), false);
assert.equal(animations.slice(-3).every(animation => animation.canceled), true, 'landing and pickup animations are released');
assert.equal(preferenceListeners.size, 0);

setReducedMotion(false);
visual = pickup();
visual.finish(source);
const previousGhost = body.children.find(child => child.className === 'library-drag-ghost');
const nextVisual = pickup();
assert.equal(previousGhost.isConnected, false, 'a new drag cancels a previous landing');
assert.equal(source.classList.contains('library-drag-arrival'), false);
assert.equal(preferenceListeners.size, 1, 'previous landing listener is removed before the next pickup');
setReducedMotion(true);
nextVisual.finish(null);
nextVisual.finish(null);
await Promise.resolve();
assert.equal(preferenceListeners.size, 0, 'duplicate finish is harmless and releases all listeners');
assert.deepEqual(body.children, [source]);

for (const [value, expected] of [['.12s', 120], ['125ms', 125], ['0ms', 0], ['160garbage', 110], ['-1ms', 110], ['160', 110]]) {
  setReducedMotion(false);
  tokens = { '--motion-pickup': value };
  const current = pickup();
  assert.equal(animations.at(-1).options.duration, expected, `duration token ${value}`);
  setReducedMotion(true);
  current.finish(null);
}
assert.equal(preferenceListeners.size, 0);

console.log('Drag visual checks passed: pressed-source geometry, live reduced motion, landing cancellation and cleanup.');

// Exercise the same pointer lifecycle as the real grid with a controlled clock.
const { bindLibraryDrag } = await import('./library-drag.mjs');
const listeners = {};
const listen = (name, fn) => { listeners[name] = fn; };
let held, spring, frame, menus = 0, drops = 0, menuOnly = false, sorting = false;
globalThis.Element = TestElement;
window.addEventListener = listen;
window.scrollY = 0;
window.scrollBy = (_, delta) => { window.scrollY = Math.max(0, Math.round(window.scrollY + delta)); };
document.addEventListener = listen;
document.removeEventListener = (name, fn) => {
  assert.equal(listeners[name], fn);
  delete listeners[name];
};
document.elementFromPoint = () => body;
body.closest = () => null;
body.setPointerCapture = () => {};
body.hasPointerCapture = () => false;
source.closest = selector => selector.includes('[data-sort-id]') ? source : null;
const originals = { setTimeout, clearTimeout };
globalThis.setTimeout = (fn, time) => {
  if (time === 700) return spring = fn;
  assert.equal(time, 330);
  held = fn;
  return fn;
};
globalThis.clearTimeout = timer => {
  if (timer === held) held = null;
  if (timer === spring) spring = null;
};
globalThis.requestAnimationFrame = fn => { frame = fn; return 1; };
globalThis.cancelAnimationFrame = () => { frame = null; };
setReducedMotion(true);
bindLibraryDrag({
  identify: () => ({ menuOnly, onHold: sorting ? null : () => menus++, hint: 'Fach ziehen' }),
  destinations: () => null, targets: () => [],
  resolve: (_, hit, x) => x > 100 ? { element: hit, label: 'Ziel', open: true } : null,
  navigate: () => assert.fail('Returning to the original slot must cancel folder navigation'),
  drop: (_, target, visual) => { drops++; visual.finish(null); }
});
function pointer(event, x = 30, pointerType = 'touch', y = 30) {
  listeners['pointer' + event]({
    target: source, pointerId: 1, pointerType, button: 0, isPrimary: true, clientX: x, clientY: y
  });
}
try {
  pointer('down');
  pointer('up');
  assert.ok(!held && !menus, 'a short tap stays a normal click');
  pointer('down');
  pointer('move', 50);
  assert.ok(!held && !menus, 'scrolling before pickup clears the timer');
  assert.ok(!listeners.touchmove, 'ordinary scrolling has no blocking listener');
  pointer('down');
  held();
  assert.ok(listeners.touchmove);
  pointer('move', 33);
  pointer('up', 32);
  assert.equal(menus, 1, 'a steady long press tolerates small finger movements');
  assert.deepEqual(body.children, [source], 'the actual tile is visible for the menu');
  let suppressed = false;
  listeners.click({ detail: 1, preventDefault() { suppressed = true; }, stopImmediatePropagation() {} });
  assert.ok(suppressed, 'a compatibility click must not open the subject');
  pointer('down');
  held();
  pointer('move', 75);
  pointer('up');
  assert.equal(menus, 1, 'a drag back to the source cannot open a menu');
  for (const type of ['touch', 'mouse']) {
    pointer('down', 30, type);
    if (type === 'touch') held();
    pointer('move', 130, type);
    pointer('up', 130, type);
  }
  assert.equal(drops, 2, 'mouse and touch drops both commit');
  for (const timeoutFirst of [false, true]) {
    pointer('down');
    held();
    pointer('move', 130);
    frame(0);
    assert.ok(body.classList.contains('drop-over'));
    const slot = body.children.find(child => child.className === 'library-drag-slot');
    slot.closest = selector => selector === '.library-drag-slot' ? slot : null;
    document.elementFromPoint = () => slot;
    pointer('move');
    if (timeoutFirst) spring(); // The hover timer can fire before the next paint.
    pointer('up');
    assert.ok(!spring && !body.classList.contains('drop-over'));
    assert.equal(drops, 2, 'the origin slot never commits a stale folder drop');
    document.elementFromPoint = () => body;
  }
  sorting = true;
  const secondFinger = () => listeners.pointerdown({ pointerType: 'touch', isPrimary: false, pointerId: 2 });
  const hide = () => { document.hidden = true; listeners.visibilitychange(); document.hidden = false; };
  for (const cancel of [() => pointer('cancel'), () => listeners.blur(), hide, secondFinger]) {
    pointer('down');
    held();
    pointer('move', 130);
    cancel();
    assert.ok(!listeners.touchmove, 'cancellation immediately releases scrolling');
    pointer('up', 130);
  }
  sorting = false;
  function scrollDistance(hz, y) {
    window.scrollY = 0;
    pointer('down', 30, 'mouse');
    pointer('move', 90, 'mouse', y);
    frame(0);
    const start = window.scrollY;
    for (let i = 1; i <= hz; i++) frame(i * 1000 / hz);
    pointer('cancel', 90, 'mouse');
    return window.scrollY - start;
  }
  for (const y of [window.innerHeight, window.innerHeight - 60]) {
    const distance = scrollDistance(60, y);
    assert.ok(distance > 0 && Math.abs(scrollDistance(120, y) - distance) < 1, 'auto-scroll speed follows time, not frame count');
  }
  assert.equal(menus, 1);
  assert.equal(drops, 2);
  assert.deepEqual(body.children, [source]);
  menuOnly = true;
  pointer('down');
  held();
  assert.ok(source.classList.contains('is-held'));
  assert.deepEqual(body.children, [source], 'A date-sorted test has no drag preview.');
  pointer('up');
  assert.ok(!source.classList.contains('is-held'));
  assert.equal(menus, 2);
  pointer('down');
  held();
  pointer('move', 130);
  pointer('up', 130);
  assert.ok(!source.classList.contains('is-held'));
  pointer('down', 30, 'mouse');
  pointer('move', 130, 'mouse');
  pointer('up', 130, 'mouse');
  assert.equal(menus, 2, 'Scrolling a test must not open its menu.');
  assert.equal(drops, 2, 'Tests remain date-sorted on touch and mouse.');
} finally {
  Object.assign(globalThis, originals);
}
console.log('Subject checks passed: touch slop, tap suppression, drop, return, timed hover, 60/120 Hz scroll and cancellation.');
