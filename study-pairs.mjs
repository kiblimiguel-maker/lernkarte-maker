const pairsPerRound = 9;

export function vocabularyPair(front, back) {
  if (front.verb || back.verb || front.bullets || back.bullets) return null;
  const first = front.term.trim();
  const second = back.term.trim();
  return first && second ? { front: first, back: second } : null;
}

function shuffle(items, random) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

function termKey(text) {
  return text.normalize('NFC').trim().toLowerCase().replace(/[’‘ʼ]/gu, "'").replace(/\s+/gu, ' ');
}

// Taps can come in either order. Identical visible words are interchangeable
// even when one translation appears on several cards or the card sides were swapped.
function pairKey(first, second) {
  return JSON.stringify(first < second ? [first, second] : [second, first]);
}

export function createPairGame(pairs, random = Math.random) {
  const game = {
    pairs: shuffle(pairs.slice(), random), random,
    round: 0, totalRounds: Math.ceil(pairs.length / pairsPerRound),
    totalPairs: pairs.length, matchedCount: 0, lives: 3, selectedId: null,
    tiles: [], roundAnswers: [], knownAnswers: new Set(),
    status: pairs.length ? 'round-complete' : 'won'
  };
  for (const pair of pairs) {
    game.knownAnswers.add(pairKey(termKey(pair.front), termKey(pair.back)));
  }
  advancePairRound(game);
  return game;
}

export function advancePairRound(game) {
  if (game.status !== 'round-complete') return false;
  const offset = game.round * pairsPerRound;
  game.round++;
  game.status = 'playing';
  game.selectedId = null;
  game.tiles = [];
  game.roundAnswers = [];
  for (const [index, pair] of game.pairs.slice(offset, offset + pairsPerRound).entries()) {
    const front = termKey(pair.front);
    const back = termKey(pair.back);
    game.roundAnswers.push(pairKey(front, back));
    game.tiles.push(
      { id: (offset + index) + '-front', side: 'front', text: pair.front, key: front, matched: false, themeId: pair.themeId },
      { id: (offset + index) + '-back', side: 'back', text: pair.back, key: back, matched: false, themeId: pair.themeId }
    );
  }
  shuffle(game.tiles, game.random);
  return true;
}

export function choosePairTile(game, id) {
  if (game.status !== 'playing') return 'ignored';
  const tile = game.tiles.find(item => item.id === id);
  if (!tile || tile.matched) return 'ignored';
  if (game.selectedId === id) {
    game.selectedId = null;
    return 'deselected';
  }
  if (game.selectedId === null) {
    game.selectedId = id;
    return 'selected';
  }
  const first = game.tiles.find(item => item.id === game.selectedId);
  game.selectedId = null;
  const answer = pairKey(first.key, tile.key);
  const index = game.roundAnswers.indexOf(answer);
  if (index === -1) {
    if (game.knownAnswers.has(answer)) return 'unavailable';
    if (--game.lives === 0) game.status = 'lost';
    return 'wrong';
  }
  game.roundAnswers.splice(index, 1);
  first.matched = tile.matched = true;
  game.matchedCount++;
  if (game.matchedCount === game.totalPairs) game.status = 'won';
  else if (!game.roundAnswers.length) game.status = 'round-complete';
  return 'matched';
}
