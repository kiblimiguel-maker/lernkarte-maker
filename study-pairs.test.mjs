import assert from 'node:assert/strict';
import { advancePairRound, choosePairTile, createPairGame, vocabularyPair } from './study-pairs.mjs';

const keepOrder = () => 0.9999;
const pairs = Array.from({ length: 20 }, (_, i) => ({ front: 'Wort ' + i, back: 'mot ' + i }));

assert.deepEqual(vocabularyPair({ term: ' nehmen ', exampleSentence: 'Ich nehme den Zug.' }, { term: 'prendre' }),
  { front: 'nehmen', back: 'prendre' });
for (const special of [{ term: 'prendre', verb: { infinitive: 'prendre' } }, { term: 'Ziele', bullets: ['A', 'B'] }, { term: '  ' }]) {
  assert.equal(vocabularyPair(special, { term: 'mot' }), null);
  assert.equal(vocabularyPair({ term: 'mot' }, special), null);
}

function pick(game, first, second) {
  assert.equal(choosePairTile(game, first), 'selected');
  return choosePairTile(game, second);
}

{
  const before = structuredClone(pairs);
  const game = createPairGame(pairs, () => 0);
  const ordered = createPairGame(pairs, keepOrder);
  assert.notDeepEqual(game.pairs, ordered.pairs);
  assert.notDeepEqual(game.tiles.map(tile => tile.id), ordered.tiles.map(tile => tile.id));
  const seen = new Set();
  for (const [index, expectedSize] of [9, 9, 2].entries()) {
    assert.equal(game.round, index + 1);
    assert.equal(game.totalRounds, 3);
    assert.equal(game.tiles.length, 2 * expectedSize);
    assert.equal(game.tiles.filter(tile => tile.side === 'front').length, expectedSize);
    assert.equal(advancePairRound(game), false, 'Unsolved cards stay in the active round');
    for (const front of game.tiles.filter(tile => tile.side === 'front')) {
      assert.equal(seen.has(front.text), false);
      seen.add(front.text);
      const expected = pairs.find(pair => pair.front === front.text).back;
      const back = game.tiles.find(tile => tile.text === expected);
      assert.equal(pick(game, back.id, front.id), 'matched');
      assert.equal(choosePairTile(game, front.id), 'ignored');
    }
    if (index < 2) {
      assert.equal(game.status, 'round-complete');
      const oldTile = game.tiles[0].id;
      assert.equal(choosePairTile(game, oldTile), 'ignored');
      assert.equal(advancePairRound(game), true);
      assert.equal(choosePairTile(game, oldTile), 'ignored', 'Tile IDs do not carry over between rounds');
    }
  }
  assert.equal(game.status, 'won');
  assert.equal(game.matchedCount, 20);
  assert.equal(seen.size, 20);
  assert.equal(game.lives, 3);
  assert.equal(advancePairRound(game), false);
  assert.deepEqual(pairs, before, 'Source content and deck order are preserved');
}

{
  const game = createPairGame(pairs, keepOrder);
  assert.equal(choosePairTile(game, 'missing'), 'ignored');
  assert.equal(pick(game, '0-front', '0-front'), 'deselected');
  assert.equal(game.lives, 3);
  for (let lives = 2; lives >= 0; lives--) {
    assert.equal(pick(game, '0-front', '1-back'), 'wrong');
    assert.equal(game.lives, lives);
    assert.equal(game.selectedId, null);
    assert.equal(game.matchedCount, 0);
  }
  assert.equal(game.status, 'lost');
  assert.equal(choosePairTile(game, '0-front'), 'ignored');
  assert.equal(advancePairRound(game), false);
}

{
  const game = createPairGame([
    { front: 'laufen', back: 'marcher' }, { front: 'laufen', back: 'courir' },
    { front: 'rennen', back: 'courir' }, { front: 'marcher', back: 'gehen' }
  ], keepOrder);
  assert.equal(pick(game, '1-front', '3-front'), 'matched', 'Equivalent printed tiles work across swapped card sides');
  assert.equal(pick(game, '0-front', '0-back'), 'unavailable', 'A valid translation already claimed cannot cost a life');
  assert.equal(pick(game, '0-front', '2-back'), 'matched');
  assert.equal(pick(game, '2-front', '1-back'), 'matched');
  assert.equal(pick(game, '0-back', '3-back'), 'matched');
  assert.equal(game.status, 'won');
  assert.equal(game.lives, 3);
}

{
  const game = createPairGame(pairs.slice(0, 10), keepOrder);
  assert.equal(pick(game, '0-front', '1-back'), 'wrong');
  for (let i = 0; i < 9; i++) assert.equal(pick(game, i + '-front', i + '-back'), 'matched');
  assert.equal(advancePairRound(game), true);
  assert.equal(game.lives, 2, 'Lost lives stay lost in the next round');
  assert.equal(game.matchedCount, 9);
  assert.equal(pick(game, '9-front', '9-back'), 'matched');
  assert.equal(game.status, 'won');
}

{
  const empty = createPairGame([]);
  assert.equal(empty.status, 'won');
  assert.deepEqual(empty.tiles, []);
  const one = createPairGame([{ front: 'Taxi', back: 'taxi' }], keepOrder);
  assert.equal(one.tiles.length, 2);
  assert.equal(pick(one, '0-front', '0-back'), 'matched');
  assert.equal(one.status, 'won');
}

console.log('Paarejagd geprüft: Vokabelerkennung, gemischte Runden, faire Mehrfachübersetzungen, Leben und Spielende.');
