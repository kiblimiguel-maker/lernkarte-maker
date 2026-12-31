import assert from 'node:assert/strict';
import { brightnessAt, createStars, ripple, settle, smear, spread } from './starfield.mjs';

const stars = createStars(2000);
assert.deepEqual(stars[7], createStars(2000)[7], 'The sky is the same on every visit.');
assert.ok(stars.every(star => Math.abs(star.angle) <= spread && star.depth < 1));
assert.ok(stars.filter(star => Math.abs(star.depth) < .15).length > stars.length * .45, 'Most stars follow the rim.');

const light = () => createStars(2000).filter(star => star.mobility > 1)[0];
const star = light(), far = light();
const pointer = { x: 0, y: 0, vx: 30, vy: 0 };
smear(star, 10, 0, pointer, 100);
smear(far, 200, 0, pointer, 100);
assert.ok(star.vx > 5, 'The pointer drags nearby stars along.');
assert.equal(far.vx, 0, 'Distant stars stay in place.');
let reach = 0;
for (let i = 0; i < 60; i++) { settle(star, 1); reach = Math.max(reach, star.dx); }
assert.ok(reach > 40, 'The smear is clearly visible.');
for (let i = 0; i < 1200; i++) settle(star, 1);
assert.deepEqual([star.dx, star.dy, star.vx, star.vy].map(Math.abs), [0, 0, 0, 0], 'The sky returns to its shape and rests.');
const text = [{ left: 0, right: 100, top: 0, bottom: 20 }];
assert.equal(brightnessAt(50, 10, text), .14, 'Stars dim behind words.');
assert.equal(brightnessAt(50, 200, text), 1);
assert.ok(brightnessAt(50, 35, text) > .14 && brightnessAt(50, 35, text) < 1, 'The transition is soft.');
assert.ok(stars.filter(star => Math.abs(star.depth) < .055).length > stars.length * .5, 'A fine rim draws a clear arc.');
const near = light(), away = light();
ripple(near, 100, 0, { x: 0, y: 0 }, 100, 1);
ripple(away, 400, 0, { x: 0, y: 0 }, 100, 1);
assert.ok(near.vx > 0 && away.vx === 0, 'The ring only moves what it passes.');
const heavy = createStars(2000).filter(star => star.mobility < .35)[0], loose = light();
for (const one of [heavy, loose]) smear(one, 10, 0, pointer, 100);
assert.ok(loose.vx > heavy.vx * 2.5, 'Stars resist the pointer differently.');
assert.ok(new Set(stars.map(star => star.spring)).size > 1000, 'Stars swing back at their own pace.');
console.log('Starfield checks passed: arc, smear and return.');
