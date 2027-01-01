'use strict';

const assert = require('node:assert/strict');
const {
  createStudySession, serializeStudySession, markCardWritten, shuffleStudyCards, getStudyCard, getStudyResult,
  getStudyResults, getStudyCurrentIndex, getNextStudyCardId,
  navigateStudySession, setStudyAnswer, updateCardAnswer, summarizeResults
} = require('./model.js');

const makeCards = () => Array.from({ length: 5 }, (_, index) => ({
  id: `mix-${index + 1}`, setId: 'mix-set', position: index,
  front: `Begriff ${index + 1}`, back: `un mot ${index + 1}`,
  correctCount: 0, incorrectCount: 0, attemptCount: 0
}));
const ids = session => session.cards.map(card => card.id);
const rate = (session, cardId, answer) => {
  const card = getStudyCard(session, cardId);
  const previous = getStudyResult(session, cardId);
  updateCardAnswer(card, previous, answer, '2026-11-05T12:00:00.000Z');
  setStudyAnswer(session, cardId, answer);
};
// A small seeded generator keeps the random checks reproducible.
const seeded = seed => () => {
  seed = (seed + 0x6D2B79F5) | 0;
  let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
  return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
};
const deck = (length, prefix = 'card') => Array.from({ length }, (_, index) => ({ id: `${prefix}-${index + 1}` }));
const answerAll = session => {
  const shown = [session.currentCardId];
  while (true) {
    setStudyAnswer(session, session.currentCardId, true);
    const next = getNextStudyCardId(session);
    if (!next) return shown;
    navigateStudySession(session, 1);
    shown.push(next);
  }
};

// 36 of 46 cards are answered. Mixing must not bring any of them back.
const long = createStudySession(deck(46));
for (let index = 0; index < 36; index++) {
  setStudyAnswer(long, long.currentCardId, index % 3 === 0);
  navigateStudySession(long, 1);
}
const longPast = ids(long).slice(0, 36);
const longAhead = ids(long).slice(36);
const longVisible = long.currentCardId;
assert.equal(shuffleStudyCards(long, seeded(1)), true);
assert.equal(getStudyCurrentIndex(long), 36, 'the position stays at card 37 of 46');
assert.notEqual(long.currentCardId, longVisible, 'the visible card takes part in the mix');
assert.deepEqual(ids(long).slice(0, 36), longPast, 'answered cards keep their place');
assert.notDeepEqual(ids(long).slice(36), longAhead);
assert.deepEqual(ids(long).slice(36).sort(), longAhead.slice().sort());
assert.deepEqual([long.knownCount, long.missedCount], [12, 24]);
assert.equal(navigateStudySession(long, -1), true);
assert.equal(long.currentCardId, 'card-36', 'back leads to the card answered last');
navigateStudySession(long, 1);
const longOrder = ids(long).slice(36);
assert.deepEqual(answerAll(long), longOrder, 'every remaining card comes exactly once and no past card returns');

const source = makeCards();
const session = createStudySession(source);
rate(session, 'mix-1', true);
navigateStudySession(session, 1);
rate(session, 'mix-2', false);
navigateStudySession(session, 1);
const beforeCards = JSON.stringify(source);
const beforeRatings = { ...session.resultsByCardId };
for (let iteration = 0; iteration < 20; iteration++) {
  const current = session.currentCardId;
  shuffleStudyCards(session, () => (iteration % 9) / 10);
  assert.notEqual(session.currentCardId, current, 'a repeated mix always shows another card');
  assert.equal(getStudyCurrentIndex(session), 2);
  assert.deepEqual(ids(session).slice(0, 2), ['mix-1', 'mix-2']);
  assert.equal(new Set(ids(session)).size, source.length);
  assert.deepEqual(session.historyCardIds, ['mix-1', 'mix-2', session.currentCardId]);
  assert.deepEqual({ ...session.resultsByCardId }, beforeRatings, 'answers stay bound to their cards');
}
assert.equal(JSON.stringify(source), beforeCards, 'mixing never changes original ordering, text, positions or counters');

const record = serializeStudySession(session);
const restored = createStudySession(source, JSON.parse(JSON.stringify(record)));
assert.deepEqual(ids(restored), ids(session), 'resume keeps the mixed order');
assert.equal(restored.currentCardId, session.currentCardId);
assert.deepEqual(restored.historyCardIds, session.historyCardIds);
assert.deepEqual({ ...restored.resultsByCardId }, beforeRatings, 'resume keeps answers on their original IDs');
assert.equal(getNextStudyCardId(restored), getNextStudyCardId(session));

// An answered card stays open, as in writing mode with its feedback visible.
const checked = createStudySession(makeCards());
rate(checked, 'mix-1', false);
assert.equal(shuffleStudyCards(checked, seeded(2)), true);
assert.equal(checked.currentCardId, 'mix-1');
assert.equal(getStudyCurrentIndex(checked), 0);
const checkedOrder = ids(checked).slice(1);
navigateStudySession(checked, 1);
assert.deepEqual(answerAll(checked), checkedOrder);

// Going back before mixing must not replay cards answered further ahead.
const backtracked = createStudySession(makeCards());
for (const answer of [true, null, true, null]) {
  if (answer !== null) rate(backtracked, backtracked.currentCardId, answer);
  navigateStudySession(backtracked, 1);
}
for (let step = 0; step < 3; step++) navigateStudySession(backtracked, -1);
assert.equal(backtracked.currentCardId, 'mix-2');
shuffleStudyCards(backtracked, seeded(3));
assert.deepEqual(ids(backtracked).slice(0, 2), ['mix-1', 'mix-3']);
const backtrackedOrder = ids(backtracked).slice(2);
assert.deepEqual(answerAll(backtracked), backtrackedOrder);

// Skipped cards are past cards too. They return only at the end, unmixed.
const skipped = createStudySession(makeCards());
navigateStudySession(skipped, 1);
navigateStudySession(skipped, 1);
shuffleStudyCards(skipped, seeded(4));
assert.deepEqual(ids(skipped).slice(0, 2), ['mix-1', 'mix-2']);
const skippedOrder = ids(skipped).slice(2);
assert.deepEqual(answerAll(skipped), [...skippedOrder, 'mix-1', 'mix-2']);

// With only skipped cards left, those are the ones ahead.
const secondPass = createStudySession(makeCards());
for (let step = 0; step < 4; step++) navigateStudySession(secondPass, 1);
assert.equal(shuffleStudyCards(secondPass, seeded(5)), true);
assert.equal(answerAll(secondPass).length, 5);

// Rounds saved by the earlier full mix scheduled answered cards again.
const oldMix = createStudySession(makeCards(), {
  cardIds: ['mix-4', 'mix-1', 'mix-5', 'mix-2', 'mix-3'], results: [null, true, null, false, null],
  historyCardIds: ['mix-1', 'mix-2', 'mix-3', 'mix-4'], historyIndex: 3, currentCardId: 'mix-4',
  shuffleRemainingCardIds: ['mix-1', 'mix-5', 'mix-2', 'mix-3']
});
assert.equal(getNextStudyCardId(oldMix), 'mix-5', 'a resumed old mix skips its answered cards');
shuffleStudyCards(oldMix, seeded(6));
assert.equal(getStudyCurrentIndex(oldMix), 3, 'the next mix repairs the position');

// Every order must be equally likely: all 24 orders of four cards behind an
// answered one, and all 18 orders that replace a visible unanswered card.
for (const [answered, size, expected] of [[true, 5, 24], [false, 4, 18]]) {
  const random = seeded(7), counts = new Map(), rounds = expected * 1000;
  for (let round = 0; round < rounds; round++) {
    const mixed = createStudySession(deck(size));
    if (answered) setStudyAnswer(mixed, 'card-1', true);
    shuffleStudyCards(mixed, random);
    const order = ids(mixed).join();
    counts.set(order, (counts.get(order) || 0) + 1);
  }
  assert.equal(counts.size, expected);
  for (const count of counts.values()) assert.ok(Math.abs(count - 1000) < 150, `an order occurred ${count} instead of about 1000 times`);
}

assert.equal(Object.hasOwn(record, 'resultsByCardId'), false, 'the snapshot stores a single ID-aligned answer sequence');
assert.deepEqual([restored.knownCount, restored.missedCount], [1, 1]);
const oldFormat = createStudySession(source, { ...record, resultsByCardId: beforeRatings });
assert.deepEqual(getStudyResults(oldFormat), getStudyResults(restored));

const interrupted = {
  id: 'saved', setId: 'mix-set', isRetry: false, cardIds: ['a', 'deleted', 'c'], results: [null, null, null],
  historyCardIds: ['a', 'deleted', 'a', 'c'], historyIndex: 0, currentCardId: 'a', index: 0
};
const survivors = [{ id: 'a' }, { id: 'c' }];
const afterDeletion = createStudySession(survivors, interrupted);
assert.deepEqual(afterDeletion.historyCardIds, ['a', 'c']);
setStudyAnswer(afterDeletion, 'a', true);
assert.equal(navigateStudySession(afterDeletion, 1), true, 'rating after deletion can reach the remaining unanswered card');
assert.equal(afterDeletion.currentCardId, 'c');

// Deleting the visible mixed card keeps the remaining round complete.
const fourCards = ['a', 'b', 'c', 'd'].map(id => ({ id }));
const beforeDeletion = createStudySession(fourCards);
setStudyAnswer(beforeDeletion, 'a', true);
navigateStudySession(beforeDeletion, 1);
shuffleStudyCards(beforeDeletion, seeded(8));
const deletedId = beforeDeletion.currentCardId;
const mixedDeletion = createStudySession(fourCards.filter(card => card.id !== deletedId), serializeStudySession(beforeDeletion));
navigateStudySession(mixedDeletion, 1);
assert.equal(new Set(answerAll(mixedDeletion)).size, 2);
assert.deepEqual([mixedDeletion.knownCount, getNextStudyCardId(mixedDeletion)], [3, null]);

const expiredRetry = createStudySession(survivors, { ...interrupted, isRetry: true, cardIds: ['deleted'], results: [false] });
assert.equal(expiredRetry.id, undefined, 'a deleted retry subset starts a fresh whole-deck round');
assert.equal(expiredRetry.isRetry, false);
assert.deepEqual(getStudyResults(expiredRetry), [null, null]);

const corrected = createStudySession(makeCards());
rate(corrected, 'mix-1', false);
shuffleStudyCards(corrected, () => 0);
rate(corrected, 'mix-1', false);
assert.equal(getStudyCard(corrected, 'mix-1').attemptCount, 1, 'revisiting a rated card after mix does not add another session attempt');
rate(corrected, 'mix-1', true);
assert.deepEqual([
  getStudyCard(corrected, 'mix-1').correctCount,
  getStudyCard(corrected, 'mix-1').incorrectCount,
  getStudyCard(corrected, 'mix-1').attemptCount
], [1, 0, 1], 'changing a previous answer after mix corrects its counters once');
assert.deepEqual(summarizeResults(getStudyResults(corrected)), { known: 1, missed: 0, unrated: 4, evaluated: 1, percentage: 100 });

assert.deepEqual([corrected.knownCount, corrected.missedCount], [1, 0], 'correcting an answer keeps totals in sync');
assert.equal(getStudyCurrentIndex(corrected), corrected.cards.findIndex(card => card.id === corrected.currentCardId));

const alreadyRated = createStudySession(makeCards());
for (const card of alreadyRated.cards) rate(alreadyRated, card.id, true);
assert.equal(shuffleStudyCards(alreadyRated, () => 0), false, 'a fully answered round has nothing left to mix');
const lastCard = createStudySession(makeCards());
for (let step = 0; step < 4; step++) {
  rate(lastCard, lastCard.currentCardId, true);
  navigateStudySession(lastCard, 1);
}
assert.equal(shuffleStudyCards(lastCard, () => 0), false, 'a single remaining card cannot be mixed');
assert.equal(lastCard.currentCardId, 'mix-5');

const one = createStudySession([makeCards()[0]]);
const oneBefore = JSON.stringify(one);
assert.equal(shuffleStudyCards(one, () => 0), false);
assert.equal(JSON.stringify(one), oneBefore);
const empty = createStudySession([]);
assert.equal(shuffleStudyCards(empty, () => 0), false);
assert.equal(empty.currentCardId, null);
assert.equal(shuffleStudyCards(null), false);

// Only the first written answer in a round counts, also after resuming it.
const writtenRound = createStudySession(makeCards());
const writtenId = writtenRound.currentCardId;
assert.equal(markCardWritten(writtenRound, writtenId), true, 'the first written attempt counts');
assert.equal(markCardWritten(writtenRound, writtenId), false, 'later attempts do not');
const writtenResume = createStudySession(makeCards(), JSON.parse(JSON.stringify(serializeStudySession(writtenRound))));
assert.equal(markCardWritten(writtenResume, writtenId), false, 'resuming keeps the first attempt');
assert.equal(markCardWritten(writtenResume, writtenResume.cards[1].id), true);
assert.equal(markCardWritten(createStudySession(makeCards()), writtenId), true, 'a new round starts fresh');

console.log('Shuffle checks passed: only cards ahead, stable position, even distribution, history, resume and corrected counters.');
