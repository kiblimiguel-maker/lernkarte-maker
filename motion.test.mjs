import assert from 'node:assert/strict';

const preference = Object.assign(new EventTarget(), { matches: false });
globalThis.matchMedia = () => preference;
const { dismissToast, shake, stopMotion, swapText, updateCount, dissolveSearch } = await import('./motion.mjs');

function mockElement(textContent = '') {
  return {
    textContent, isConnected: true, effects: [], style: {},
    animate() {
      let finish, cancel;
      const finished = new Promise((resolve, reject) => { finish = resolve; cancel = reject; });
      const effect = { finished, finish, cancel() { this.cancelled = true; cancel(); } };
      this.effects.push(effect);
      return effect;
    },
    setAttribute() {},
    remove() { this.isConnected = false; }
  };
}

const count = mockElement('0');
updateCount(count, 1);
assert.equal(count.textContent, '1', 'rating updates synchronously');
updateCount(count, 1);
assert.equal(count.effects.length, 1, 'unchanged counters stay still');
updateCount(count, 2);
assert.equal(count.effects[0].cancelled, true, 'rapid ratings replace the previous animation');
updateCount(count, 0, false);
assert.equal(count.effects[1].cancelled, true, 'a reset leaves no stale pop');
assert.equal(count.effects.length, 2);

const toast = mockElement();
let removed = 0;
dismissToast(toast, () => removed++);
stopMotion(toast);
await Promise.resolve();
assert.equal(removed, 0, 'a replaced toast cannot remove its successor');
dismissToast(toast, () => removed++);
toast.effects.at(-1).finish();
await Promise.resolve();
assert.equal(removed, 1);

globalThis.document = { createElement: () => mockElement() };
let ink;
const field = {
  ...mockElement(), value: '',
  parentElement: { querySelector: () => ink?.isConnected ? ink : null },
  after(node) { ink = node; }
};
dissolveSearch(field, 'Buch');
assert.equal(ink.textContent, 'Buch');
field.value = 'Tag';
dissolveSearch(field, '');
assert.equal(ink.isConnected, false, 'typing immediately removes the previous query');

const button = mockElement('Prüfen');
swapText(button, 'Weiter');
dismissToast(toast, () => removed++);
preference.matches = true;
preference.dispatchEvent(new Event('change'));
await Promise.resolve();
assert.equal(button.effects[0].cancelled, true);
assert.equal(button.textContent, 'Weiter');
assert.equal(removed, 2, 'live reduced motion cleans up a closing toast');
swapText(button, 'Prüfen');
shake(button);
updateCount(button, 3);
assert.equal(button.effects.length, 1, 'no new motion while reduced');
assert.equal(button.textContent, '3');
dismissToast(toast, () => removed++);
assert.equal(removed, 3, 'reduced motion skips the exit but still dismisses');

preference.matches = false;
dismissToast({ isConnected: true }, () => removed++);
assert.equal(removed, 4, 'no Web Animations API required to finish dismissal');
console.log('Motion checks passed: immediate state, interrupted feedback, search clearing, toast replacement and live reduced motion.');
