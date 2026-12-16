import assert from 'node:assert/strict';

const preference = Object.assign(new EventTarget(), { matches: false });
globalThis.matchMedia = () => preference;
const { dismissToast, shake, stopMotion, swapText, updateCount, dissolveSearch } = await import('./motion.mjs');

function mockElement(textContent = '') {
  return {
    textContent, isConnected: true, effects: [], style: {},
    animate(frames) {
      let finish, cancel;
      const finished = new Promise((resolve, reject) => { finish = resolve; cancel = reject; });
      const effect = { frames, finished, finish, cancel() { this.cancelled = true; cancel(); } };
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

// Opening, closing and immediately reopening must keep the same folder links.
globalThis.Element = class { animate() {} };
globalThis.getComputedStyle = () => ({ opacity: '1' });
const { toggleBranch, revealPage, finishBoot, fillMeter, switchPanel } = await import('./transitions.mjs');
const meter = { firstElementChild: mockElement(), getAttribute: () => '50' };
fillMeter(meter, 50);
assert.equal(meter.firstElementChild.effects.length, 0, 'unchanged results stay still');
fillMeter(meter, 25);
assert.equal(meter.firstElementChild.effects.length, 1);
meter.getAttribute = () => null;
fillMeter(meter, 50);
assert.equal(meter.firstElementChild.effects[0].cancelled, true, 'reset reverses a filling bar');
const panels = { '#study-stage': mockElement(), '#study-write-panel': mockElement(), '#study-pairs-panel': mockElement() };
const dialog = { open:true, querySelector: key => panels[key] };
switchPanel(dialog, 'cards', 'write');
switchPanel(dialog, 'write', 'play');
assert.ok(panels['#study-write-panel'].effects[0].cancelled);
const board = panels['#study-pairs-panel'];
assert.ok(board.effects[0].frames.every(frame => !frame.translate && !frame.transform));
switchPanel(dialog, 'play', 'play');
assert.equal(board.effects.length, 1);
document.hidden = true;
switchPanel(dialog, 'play', 'cards');
assert.equal(panels['#study-stage'].effects.length, 0);
assert.ok(board.effects[0].cancelled);
document.hidden = false;

const classes = new Set();
const list = {
  ...mockElement(), hidden: true, scrollHeight: 180, children: 5,
  classList: { add: name => classes.add(name), remove: name => classes.delete(name) },
  replaceChildren() { this.children = 0; },
  getBoundingClientRect() { return { height: 62 }; }
};
toggleBranch(list, true);
toggleBranch(list, false);
assert.ok(list.inert, 'links leave the tab sequence immediately');
toggleBranch(list, true);
await Promise.resolve();
assert.equal(list.children, 5);
assert.equal(list.inert, false);
assert.ok(list.effects[0].cancelled && list.effects[1].cancelled);
list.effects[2].finish();
await Promise.resolve();
assert.equal(classes.size, 0);

const items = Array.from({length: 1000}, () => ({ ...mockElement(), querySelector: () => null }));
const heading = mockElement();
const root = {
  querySelector: selector => selector.includes('h1') ? heading : null,
  querySelectorAll: () => [{ children: items }]
};
revealPage(root);
assert.equal(items.filter(item => item.effects.length).length, 6, 'stagger is bounded');
for (const element of [heading, ...items.slice(0, 6)]) {
  const [effect] = element.effects;
  assert.ok(effect.frames.every(frame => Object.keys(frame).join() === 'opacity'),
    'Navigation fades headings and tiles at their final position.');
  assert.equal(effect.frames.at(-1).opacity, 1);
}
toggleBranch(list, false);
preference.matches = true;
preference.dispatchEvent(new Event('change'));
await Promise.resolve();
assert.equal(list.hidden, true);
assert.equal(list.children, 0);
assert.equal(classes.size, 0);
revealPage(root);
assert.equal(heading.effects.length, 1, 'Reduced motion skips page fades.');
assert.ok(items[0].effects[0].cancelled, 'Switching to reduced motion stops the tile fade.');
const boot = { hidden: false, querySelector: () => null };
const destination = { hidden: true };
finishBoot(boot, destination);
assert.ok(boot.hidden && !destination.hidden, 'reduced motion reveals the destination synchronously');
console.log('Transition checks passed: rapid reversals, capped stagger, cancellation and instant handoff.');
