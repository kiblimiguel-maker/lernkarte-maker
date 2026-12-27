import assert from 'node:assert/strict';

const listeners = {};
const listen = (type, handler) => { (listeners[type] ||= []).push(handler); };
const emit = (type, event = {}) => (listeners[type] || []).forEach(handler => handler(event));
const attributes = new Set(), properties = new Map();
const root = {
  dataset: {},
  hasAttribute: name => attributes.has(name),
  toggleAttribute: (name, on) => { if (on) attributes.add(name); else attributes.delete(name); },
  style: { setProperty: (name, value) => properties.set(name, value), removeProperty: name => properties.delete(name) }
};
const viewport = { height: 700, offsetTop: 0, scale: 1, addEventListener: (type, handler) => listen('viewport-' + type, handler) };
globalThis.document = { documentElement: root, activeElement: null, addEventListener: listen };
globalThis.window = { visualViewport: viewport, innerHeight: 700 };
globalThis.matchMedia = () => ({ matches: true });
globalThis.addEventListener = listen;
globalThis.requestAnimationFrame = callback => { callback(); return 0; };
await import('./touch-input.mjs');

const target = editable => ({ closest: () => editable ? {} : null });
assert.equal(root.dataset.input, 'touch', 'A phone starts without keyboard focus rings.');
emit('keydown', { key: 'a', target: target(true) });
emit('keydown', { key: 'ArrowLeft', target: target(true) });
assert.equal(root.dataset.input, 'touch', 'Typing on the screen keyboard is not navigation.');
emit('keydown', { key: 'Tab', target: target(true) });
assert.equal(root.dataset.input, undefined, 'Tab restores focus rings.');
emit('pointerdown', { pointerType: 'mouse' });
assert.equal(root.dataset.input, 'mouse', 'A click that opens a dialog does not draw a focus ring.');
emit('keydown', { key: 'ArrowDown', target: target(false) });
assert.equal(root.dataset.input, undefined, 'Arrow keys restore focus rings.');
emit('pointerdown', { pointerType: 'touch' });
assert.equal(root.dataset.input, 'touch');

let scrolled = 0;
const field = (kind, top) => ({
  matches: () => true,
  closest: selector => selector.split(', ').includes(kind) ? {} : null,
  // The browser reports the position after the current lift.
  getBoundingClientRect: () => { const y = top + parseInt(properties.get('--keyboard-lift') || '0', 10); return { top: y, bottom: y + 44 }; },
  scrollIntoView: () => { scrolled++; }
});
const resize = (height, inner = 700) => { viewport.height = height; window.innerHeight = inner; emit('viewport-resize'); };

document.activeElement = field('.dialog', 100);
resize(380);
assert.equal(properties.get('--visible-height'), '380px');
assert.ok(attributes.has('data-keyboard') && !attributes.has('data-keyboard-lift'));
resize(370);
assert.equal(scrolled, 1, 'The field is revealed once, not on every viewport change.');
viewport.scale = 2;
resize(350);
assert.ok(!attributes.has('data-keyboard'), 'Pinch zoom is not a keyboard.');
viewport.scale = 1;

document.activeElement = field('.study-dialog', 150);
resize(75, 290);
assert.equal(properties.get('--keyboard-lift'), '-143px');
emit('viewport-scroll');
assert.equal(properties.get('--keyboard-lift'), '-143px', 'Repeated events must not move the screen again.');
document.activeElement = null;
resize(290, 290);
assert.equal(attributes.size, 0);
assert.equal(properties.size, 0, 'Closing the keyboard restores the layout.');
console.log('Touch input checks passed: focus rings, screen keyboard, pinch zoom and field visibility.');
