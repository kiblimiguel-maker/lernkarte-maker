(() => {
  'use strict';

  const emptyLibrary = () => ({ subjects: [], folders: [], sets: [], cards: [], recent: [], studySessions: {}, studyHistory: [] });
  const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const records = value => Array.isArray(value) ? value.filter(isRecord) : [];
  const count = value => Number.isFinite(value) && value >= 0 ? value : 0;

  const libraryCollectionKey = type => ({ subject: 'subjects', folder: 'folders', set: 'sets' })[type];
  const libraryScope = (record, type) => type === 'subject' ? 'subjects' : JSON.stringify([
    record.subjectId || null, type === 'folder' ? record.parentId || null : record.folderId || null
  ]);
  const hasLibraryPosition = record => Number.isSafeInteger(record.position) && record.position >= 0;
  const orderedLibraryRecords = collection => collection.map((record, index) => ({ record, index })).sort((a, b) => {
    if (hasLibraryPosition(a.record) && hasLibraryPosition(b.record)) return a.record.position - b.record.position || a.index - b.index;
    if (hasLibraryPosition(a.record) !== hasLibraryPosition(b.record)) return hasLibraryPosition(a.record) ? -1 : 1;
    return a.index - b.index;
  }).map(({ record }) => record);

  // Position lives inside each existing JSON record. Array indices are only
  // presentation order and never identify a subject, folder, or learning set.
  function normalizeLibraryOrder(collection, type) {
    const scopes = new Map();
    for (const record of collection) {
      const key = libraryScope(record, type);
      if (!scopes.has(key)) scopes.set(key, []);
      scopes.get(key).push(record);
    }
    for (const [key, group] of scopes) scopes.set(key, { records: orderedLibraryRecords(group).map((record, position) => ({ ...record, position })), index: 0 });
    return collection.map(record => {
      const group = scopes.get(libraryScope(record, type));
      return group.records[group.index++];
    });
  }

  function normalizeFolderParents(folders) {
    const byId = new Map(folders.map(folder => [folder.id, folder]));
    for (const folder of folders) {
      if (!folder.parentId) continue;
      const parent = byId.get(folder.parentId);
      if (!parent || parent.id === folder.id || parent.subjectId !== folder.subjectId) folder.parentId = null;
    }
    const state = new Map();
    for (const folder of folders) {
      if (state.has(folder.id)) continue;
      const path = [];
      let current = folder;
      while (current && !state.has(current.id)) {
        state.set(current.id, 'visiting');
        path.push(current);
        current = byId.get(current.parentId);
      }
      // Break one edge, retaining every folder and all learning set relations.
      if (current && state.get(current.id) === 'visiting') current.parentId = null;
      for (const item of path) state.set(item.id, 'done');
    }
    return folders;
  }

  function getFolderDescendantIds(library, folderId) {
    const folders = records(library?.folders);
    const root = folders.find(folder => folder.id === folderId);
    if (!root) return [];
    const children = new Map();
    for (const folder of folders) {
      if (folder.subjectId !== root.subjectId || !folder.parentId) continue;
      if (!children.has(folder.parentId)) children.set(folder.parentId, []);
      children.get(folder.parentId).push(folder.id);
    }
    const visited = new Set([folderId]);
    const result = [];
    const queue = [folderId];
    for (let index = 0; index < queue.length; index++) {
      for (const childId of children.get(queue[index]) || []) {
        if (visited.has(childId)) continue;
        visited.add(childId);
        result.push(childId);
        queue.push(childId);
      }
    }
    return result;
  }

  function getLibrarySiblings(library, type, id) {
    const key = libraryCollectionKey(type);
    if (!key || !Array.isArray(library?.[key])) return [];
    const collection = records(library[key]);
    const source = collection.find(record => record.id === id);
    if (!source) return [];
    return orderedLibraryRecords(collection.filter(record => libraryScope(record, type) === libraryScope(source, type)));
  }

  // Call after changing an item's scope and before inserting a new item. The
  // current record is excluded, so moving between folders always appends safely.
  function nextLibraryPosition(library, type, item) {
    const key = libraryCollectionKey(type);
    if (!key || !isRecord(item)) return 0;
    const siblings = records(library?.[key]).filter(record => record.id !== item.id && libraryScope(record, type) === libraryScope(item, type));
    return siblings.reduce((last, record) => Math.max(last, hasLibraryPosition(record) ? record.position : -1), -1) + 1;
  }

  // Tests and ordinary folders both promote their direct children. Compute each
  // destination position once and leave the original arrays available for rollback.
  function withoutLibraryFolder(library, item) {
    const { subjectId, id } = item, parentId = item.parentId || null;
    const folders = library.folders.filter(folder => folder.id !== id);
    let folderPosition = nextLibraryPosition({ folders }, 'folder', { subjectId, parentId });
    let setPosition = nextLibraryPosition(library, 'set', { subjectId, folderId: parentId });
    return {
      folders: folders.map(folder => folder.parentId === id
        ? { ...folder, parentId, position: folderPosition++ } : folder),
      sets: library.sets.map(set => set.folderId === id
        ? { ...set, folderId: parentId, position: setPosition++ } : set)
    };
  }

  function reorderLibraryItems(library, { type, id, targetId, placement = 'before' } = {}) {
    const key = libraryCollectionKey(type);
    if (!key || typeof id !== 'string' || typeof targetId !== 'string' || id === targetId || !['before', 'after'].includes(placement)) return false;
    const siblings = getLibrarySiblings(library, type, id);
    if (!siblings.some(record => record.id === targetId) || new Set(siblings.map(record => record.id)).size !== siblings.length) return false;
    const source = siblings.find(record => record.id === id);
    const ordered = siblings.filter(record => record.id !== id);
    const targetIndex = ordered.findIndex(record => record.id === targetId) + (placement === 'after' ? 1 : 0);
    ordered.splice(targetIndex, 0, source);
    if (ordered.every((record, index) => record === siblings[index])) return false;
    ordered.forEach((record, position) => { record.position = position; });
    let next = 0;
    library[key] = library[key].map(record => isRecord(record) && libraryScope(record, type) === libraryScope(source, type) ? ordered[next++] : record);
    return true;
  }

  // A move dialog lists every possible parent. Build the indexes once for that
  // list. An actual move always takes a fresh snapshot before changing records.
  function prepareLibraryMove(library, type, id) {
    if (!['set', 'folder'].includes(type) || typeof id !== 'string' || !id) return null;
    const key = libraryCollectionKey(type);
    if (!isRecord(library) || !Array.isArray(library[key])) return null;
    const folders = records(library.folders);
    const folderById = new Map(folders.map(folder => [folder.id, folder]));
    if (folderById.size !== folders.length) return null;
    const collection = type === 'folder' ? folders : records(library[key]);
    if (type === 'set' && new Set(collection.map(record => record.id)).size !== collection.length) return null;
    const source = collection.find(record => record.id === id);
    const subjectIds = new Set(records(library.subjects).map(subject => subject.id));
    if (!source?.subjectId || !subjectIds.has(source.subjectId)) return null;
    const parentField = type === 'folder' ? 'parentId' : 'folderId';

    const validAncestry = new Map();
    function validParent(subjectId, folderId) {
      const path = new Set();
      let parentId = folderId;
      let valid = true;
      while (parentId) {
        const parent = folderById.get(parentId);
        if (!parent || parent.subjectId !== subjectId || path.has(parentId) ||
            (type === 'folder' && parentId === id)) {
          valid = false;
          break;
        }
        if (validAncestry.has(parentId)) {
          valid = validAncestry.get(parentId);
          break;
        }
        path.add(parentId);
        parentId = parent.parentId;
      }
      for (const seen of path) validAncestry.set(seen, valid);
      return valid;
    }

    function collectSubtree() {
      const folderIds = new Set([id, ...getFolderDescendantIds(library, id)]);
      const sets = records(library.sets);
      if (new Set(sets.map(record => record.id)).size !== sets.length) return null;
      const containedSets = sets.filter(record => folderIds.has(record.folderId));
      if (containedSets.some(record => record.subjectId !== source.subjectId) ||
        folders.some(record => folderIds.has(record.parentId) && !folderIds.has(record.id))) return null;
      const subtree = [];
      for (const descendantId of folderIds) {
        if (descendantId !== id) subtree.push(folderById.get(descendantId));
      }
      return subtree.concat(containedSets);
    }

    let subtree;
    function destination(subjectId = source.subjectId, folderId, reorder = false) {
      if (typeof subjectId !== 'string' || !subjectId || !subjectIds.has(subjectId) ||
          !(folderId === null || (typeof folderId === 'string' && folderId))) return null;
      if (!reorder && subjectId === source.subjectId && folderId === (source[parentField] || null)) return null;
      if (!validParent(subjectId, folderId)) return null;
      if (type === 'folder' && subjectId !== source.subjectId) {
        if (subtree === undefined) subtree = collectSubtree();
        return subtree && { subjectId, subtree };
      }
      return { subjectId, subtree: [] };
    }
    return { key, collection, source, parentField, destination };
  }

  function createMoveDestinationCheck(library, type, id) {
    const move = prepareLibraryMove(library, type, id);
    return (subjectId, folderId) => Boolean(move?.destination(subjectId, folderId));
  }

  // Only the final drop or a precise insertion preview needs sorted siblings.
  function planLibraryMove(library, { type, id, folderId, subjectId, targetId, placement = 'before' } = {}) {
    if ((targetId !== undefined && (typeof targetId !== 'string' || !targetId || targetId === id)) ||
        !['before', 'after'].includes(placement)) return null;
    const move = prepareLibraryMove(library, type, id);
    if (!move) return null;
    const { key, collection, source, parentField, destination } = move;
    const target = destination(subjectId, folderId, targetId !== undefined);
    if (!target) return null;
    const { subjectId: destinationSubject, subtree } = target;
    const previousScope = libraryScope(source, type);
    const destinationScope = libraryScope({ ...source, subjectId: destinationSubject, [parentField]: folderId }, type);
    const previousSiblings = orderedLibraryRecords(collection.filter(record => libraryScope(record, type) === previousScope));
    const destinationSiblings = orderedLibraryRecords(collection.filter(record => record.id !== id && libraryScope(record, type) === destinationScope));
    const targetIndex = targetId === undefined ? destinationSiblings.length : destinationSiblings.findIndex(record => record.id === targetId);
    if (targetIndex < 0) return null;
    destinationSiblings.splice(targetIndex + Number(targetId !== undefined && placement === 'after'), 0, source);
    if (previousScope === destinationScope && destinationSiblings.every((record, index) => record === previousSiblings[index])) return null;

    return { key, source, parentField, destinationSubject, previousScope, destinationScope, previousSiblings, destinationSiblings, subtree };
  }

  function canMoveLibraryItem(library, options) {
    if (!options) return false;
    const { type, id, subjectId, folderId, targetId, placement } = options;
    if (targetId === undefined && placement === undefined) {
      return Boolean(prepareLibraryMove(library, type, id)?.destination(subjectId, folderId));
    }
    return Boolean(planLibraryMove(library, options));
  }

  // Moving retains stable IDs, including the references held by live sessions.
  function moveLibraryItem(library, options = {}) {
    const plan = planLibraryMove(library, options);
    if (!plan) return false;
    const { type, folderId, timestamp } = options;
    const { key, source, parentField, destinationSubject, previousScope, destinationScope, previousSiblings, destinationSiblings, subtree } = plan;

    if (previousScope !== destinationScope) {
      source[parentField] = folderId;
      source.subjectId = destinationSubject;
      if (typeof timestamp === 'string') source.updatedAt = timestamp;
      for (const record of subtree) {
        record.subjectId = destinationSubject;
        if (typeof timestamp === 'string') record.updatedAt = timestamp;
      }
    }

    const groups = new Map([
      [previousScope, { items: previousSiblings.filter(record => record !== source), index: 0 }],
      [destinationScope, { items: destinationSiblings, index: 0 }]
    ]);
    for (const { items } of groups.values()) items.forEach((record, position) => { record.position = position; });
    library[key] = library[key].map(record => {
      if (!isRecord(record)) return record;
      const group = groups.get(libraryScope(record, type));
      return group ? group.items[group.index++] : record;
    });
    return true;
  }

  function normalizeLibrary(value) {
    if (!isRecord(value)) return emptyLibrary();

    const library = { ...emptyLibrary(), ...value };
    for (const key of ['subjects', 'folders', 'sets', 'recent', 'studyHistory']) library[key] = records(value[key]);
    library.folders = normalizeFolderParents(library.folders.map(folder => ({ ...folder })));
    for (const type of ['subject', 'folder', 'set']) {
      const key = libraryCollectionKey(type);
      library[key] = normalizeLibraryOrder(library[key], type);
    }
    library.studySessions = isRecord(value.studySessions) ? Object.fromEntries(Object.entries(value.studySessions).filter(([, session]) =>
      isRecord(session) && Array.isArray(session.cardIds) && Array.isArray(session.results) && session.cardIds.length > 0 && session.cardIds.length === session.results.length && session.cardIds.every(cardId => typeof cardId === 'string') && session.results.every(result => result === null || typeof result === 'boolean') && Number.isInteger(session.index) && session.index >= 0 && session.index < session.cardIds.length
    )) : {};
    library.cards = records(value.cards).map((card, index) => ({
      ...card,
      position: Number.isFinite(card.position) ? card.position : index,
      correctCount: count(card.correctCount),
      incorrectCount: count(card.incorrectCount),
      attemptCount: Math.max(count(card.attemptCount), count(card.correctCount) + count(card.incorrectCount))
    }));
    return library;
  }

  function nextCardPosition(cards, setId) {
    let next = 0;
    for (const card of cards) {
      if (card.setId === setId && Number.isSafeInteger(card.position)) next = Math.max(next, card.position + 1);
    }
    return next;
  }

  function moveCardInOrder(cards, id, direction, timestamp) {
    if (direction !== -1 && direction !== 1) return false;
    const index = cards.findIndex(card => card.id === id);
    const destination = index + direction;
    if (index < 0 || destination < 0 || destination >= cards.length) return false;

    const distinctPositions = cards.every(({ position }, i) =>
      Number.isSafeInteger(position) && (i === 0 || position > cards[i - 1].position));
    const updatePosition = (card, position) => {
      if (card.position === position) return;
      card.position = position;
      card.updatedAt = timestamp;
    };
    if (distinctPositions) {
      const sourcePosition = cards[index].position;
      updatePosition(cards[index], cards[destination].position);
      updatePosition(cards[destination], sourcePosition);
    } else {
      // Repair tied or legacy positions so the new order survives a reload.
      const ordered = cards.slice();
      [ordered[index], ordered[destination]] = [ordered[destination], ordered[index]];
      ordered.forEach(updatePosition);
    }
    return true;
  }

  function createImportedCards(rows, { setId, position, timestamp, createId }) {
    return rows.map((row, index) => ({
      id: createId(),
      setId,
      front: row.front,
      back: row.back,
      ...(row.englishSide === 'back' && { englishSide: 'back' }),
      ...(row.frontExampleSentence ? { frontExampleSentence: row.frontExampleSentence } : {}),
      ...(row.backExampleSentence ? { backExampleSentence: row.backExampleSentence } : {}),
      position: position + index,
      correctCount: 0,
      incorrectCount: 0,
      attemptCount: 0,
      lastReviewedAt: null,
      nextReviewAt: null,
      createdAt: timestamp,
      updatedAt: timestamp
    }));
  }

  function createCopiedCards(cards, { setId, position = 0, timestamp, createId }) {
    return records(cards).map((card, index) => ({
      ...card,
      id: createId(),
      setId,
      position: position + index,
      correctCount: 0,
      incorrectCount: 0,
      attemptCount: 0,
      lastReviewedAt: null,
      nextReviewAt: null,
      createdAt: timestamp,
      updatedAt: timestamp
    }));
  }

  function nextSetName(sets, subjectId, folderId = null) {
    const used = new Set();
    for (const set of records(sets)) {
      if (set.subjectId !== subjectId || (set.folderId || null) !== (folderId || null)) continue;
      const match = typeof set.name === 'string' ? set.name.match(/^Lernstapel\s+(\d+)$/i) : null;
      if (match) used.add(Number(match[1]));
    }
    let number = 1;
    while (used.has(number)) number++;
    return `Lernstapel ${number}`;
  }

  function swapSetCardSides(cards, setId, timestamp) {
    let swapped = 0;
    for (const card of records(cards)) {
      if (card.setId !== setId) continue;
      [card.front, card.back] = [card.back, card.front];
      if (card.englishSide === 'front' || card.englishSide === 'back') {
        card.englishSide = card.englishSide === 'front' ? 'back' : 'front';
      }
      [card.frontExampleSentence, card.backExampleSentence] = [card.backExampleSentence, card.frontExampleSentence];
      if (!card.frontExampleSentence) delete card.frontExampleSentence;
      if (!card.backExampleSentence) delete card.backExampleSentence;
      if (timestamp) card.updatedAt = timestamp;
      swapped++;
    }
    return swapped;
  }

  const missedReviewDelay = 10 * 60_000;
  const knownReviewDelay = 24 * 60 * 60_000;

  function updateReviewTime(card, known, timestamp) {
    card.lastReviewedAt = timestamp;
    card.nextReviewAt = new Date(new Date(timestamp).getTime() + (known ? knownReviewDelay : missedReviewDelay)).toISOString();
    card.updatedAt = timestamp;
  }

  function lastAnswerWasMissed(card) {
    if (!count(card.incorrectCount)) return false;
    if (!count(card.correctCount)) return true;
    // Existing cards encode their most recent answer in the scheduled interval.
    // Mixed totals without usable dates cannot identify the last answer.
    return Date.parse(card.nextReviewAt) - Date.parse(card.lastReviewedAt) === missedReviewDelay;
  }

  function recordCardAnswer(card, known, timestamp) {
    if (known) card.correctCount = count(card.correctCount) + 1;
    else card.incorrectCount = count(card.incorrectCount) + 1;
    card.attemptCount = count(card.attemptCount) + 1;
    updateReviewTime(card, known, timestamp);
    return card;
  }

  function updateCardAnswer(card, previousAnswer, nextAnswer, timestamp) {
    if (previousAnswer === null || typeof previousAnswer !== 'boolean') {
      recordCardAnswer(card, nextAnswer, timestamp);
      return;
    }
    if (previousAnswer === nextAnswer) {
      updateReviewTime(card, nextAnswer, timestamp);
      return;
    }
    if (previousAnswer) card.correctCount = Math.max(0, count(card.correctCount) - 1);
    else card.incorrectCount = Math.max(0, count(card.incorrectCount) - 1);
    if (nextAnswer) card.correctCount = count(card.correctCount) + 1;
    else card.incorrectCount = count(card.incorrectCount) + 1;
    card.attemptCount = Math.max(count(card.attemptCount), card.correctCount + card.incorrectCount);
    updateReviewTime(card, nextAnswer, timestamp);
  }

  function createStudySession(cards, saved = null) {
    const byId = new Map(records(cards).filter(card => typeof card.id === 'string').map(card => [card.id, card]));
    const savedIds = Array.isArray(saved?.cardIds) ? [...new Set(saved.cardIds.filter(id => byId.has(id)))] : [];
    // A saved retry whose entire subset was deleted no longer represents a round.
    if (Array.isArray(saved?.cardIds) && saved.cardIds.length && !savedIds.length) saved = null;
    const cardIds = savedIds.length ? savedIds : [...byId.keys()];
    const indexByCardId = new Map(cardIds.map((id, index) => [id, index]));
    const orderedCards = cardIds.map(id => byId.get(id));
    const resultsByCardId = Object.create(null);
    for (const [cardId, result] of Object.entries(saved?.resultsByCardId || {})) {
      if (indexByCardId.has(cardId) && (result === null || typeof result === 'boolean')) resultsByCardId[cardId] = result;
    }
    if (Array.isArray(saved?.results) && Array.isArray(saved?.cardIds)) saved.cardIds.forEach((cardId, index) => {
      if (indexByCardId.has(cardId) && resultsByCardId[cardId] === undefined && (saved.results[index] === null || typeof saved.results[index] === 'boolean')) resultsByCardId[cardId] = saved.results[index];
    });
    let knownCount = 0, missedCount = 0;
    for (const cardId of cardIds) {
      if (resultsByCardId[cardId] === true) knownCount++;
      else if (resultsByCardId[cardId] === false) missedCount++;
      else resultsByCardId[cardId] = null;
    }

    const fallbackIndex = Number.isInteger(saved?.index) ? Math.max(0, Math.min(saved.index, cardIds.length - 1)) : 0;
    const fallbackCurrent = cardIds[fallbackIndex];
    const originalHistory = Array.isArray(saved?.historyCardIds) ? saved.historyCardIds : [];
    const cursor = Number.isInteger(saved?.historyIndex) ? Math.max(0, saved.historyIndex) : originalHistory.length - 1;
    const savedHistory = [];
    let restoredCursor = 0;
    for (let i = 0; i < originalHistory.length; i++) {
      const id = originalHistory[i];
      if (!indexByCardId.has(id)) continue;
      // Removing a card between two visits can make both neighbours identical.
      if (savedHistory.at(-1) !== id) savedHistory.push(id);
      if (i <= cursor) restoredCursor = savedHistory.length - 1;
    }
    const savedCurrent = typeof saved?.currentCardId === 'string' && indexByCardId.has(saved.currentCardId) ? saved.currentCardId : fallbackCurrent;
    let historyCardIds = savedHistory.length ? savedHistory : cardIds.slice(0, fallbackIndex + 1);
    let historyIndex = savedHistory.length ? restoredCursor : historyCardIds.length - 1;
    if (!savedHistory.length) {
      const visited = new Set(historyCardIds);
      for (const cardId of cardIds) if (resultsByCardId[cardId] !== null && !visited.has(cardId)) {
        historyCardIds.push(cardId);
        visited.add(cardId);
      }
    }
    if (savedCurrent && historyCardIds[historyIndex] !== savedCurrent) {
      const currentInHistory = historyCardIds.lastIndexOf(savedCurrent);
      if (currentInHistory >= 0) historyIndex = currentInHistory;
      else {
        historyCardIds = historyCardIds.slice(0, historyIndex + 1);
        historyCardIds.push(savedCurrent);
        historyIndex = historyCardIds.length - 1;
      }
    }
    const currentCardId = historyCardIds[historyIndex];
    return {
      id: saved?.id,
      setId: saved?.setId,
      startedAt: saved?.startedAt,
      isRetry: saved?.isRetry === true,
      cards: orderedCards,
      indexByCardId,
      visitedCardIds: new Set(historyCardIds),
      writtenCardIds: new Set(Array.isArray(saved?.writtenCardIds) ? saved.writtenCardIds.filter(id => indexByCardId.has(id)) : []),
      knownCount,
      missedCount,
      resultsByCardId,
      historyCardIds,
      historyIndex,
      currentCardId: currentCardId || cardIds[0] || null
    };
  }

  function getStudyResults(session) {
    return session.cards.map(card => session.resultsByCardId[card.id] ?? null);
  }

  function serializeStudySession(session) {
    // IDs and answers use the same order. Older clients can restore this format too.
    return {
      id: session.id, setId: session.setId, startedAt: session.startedAt, isRetry: session.isRetry,
      cardIds: session.cards.map(card => card.id), results: getStudyResults(session),
      historyCardIds: session.historyCardIds.slice(), historyIndex: session.historyIndex,
      currentCardId: session.currentCardId, index: Math.max(0, getStudyCurrentIndex(session)),
      missedCardIdsCopied: [...(session.missedCardIdsCopied || [])],
      writtenCardIds: [...session.writtenCardIds]
    };
  }

  function getStudyResult(session, cardId = session?.currentCardId) {
    return session && cardId ? (session.resultsByCardId[cardId] ?? null) : null;
  }

  function getStudyCurrentIndex(session) {
    return session?.indexByCardId.get(session.currentCardId) ?? -1;
  }

  function getStudyCard(session, cardId = session?.currentCardId) {
    return session?.cards[session.indexByCardId.get(cardId)] ?? null;
  }

  function getNextStudyCardId(session) {
    if (!session?.cards.length) return null;
    if (session.historyIndex < session.historyCardIds.length - 1) return session.historyCardIds[session.historyIndex + 1];
    if (session.knownCount + session.missedCount === session.cards.length) return null;
    const currentIndex = getStudyCurrentIndex(session);
    const allVisited = session.visitedCardIds.size === session.cards.length;
    let firstSkipped = null;
    for (let step = 1; step < session.cards.length; step++) {
      const cardId = session.cards[(currentIndex + step) % session.cards.length].id;
      if (getStudyResult(session, cardId) !== null) continue;
      if (allVisited || !session.visitedCardIds.has(cardId)) return cardId;
      firstSkipped ??= cardId;
    }
    return firstSkipped;
  }

  function appendStudyVisit(session, cardId) {
    if (session.historyIndex < session.historyCardIds.length - 1) {
      session.historyCardIds.length = session.historyIndex + 1;
      session.visitedCardIds = new Set(session.historyCardIds);
    }
    session.historyCardIds.push(cardId);
    session.visitedCardIds.add(cardId);
    session.historyIndex = session.historyCardIds.length - 1;
    session.currentCardId = cardId;
  }

  function visitStudyCard(session, cardId) {
    if (!session?.indexByCardId.has(cardId) || cardId === session.currentCardId) return false;
    const forwardIndex = session.historyCardIds.indexOf(cardId, session.historyIndex + 1);
    if (forwardIndex >= 0) {
      session.historyIndex = forwardIndex;
      session.currentCardId = cardId;
      return true;
    }
    appendStudyVisit(session, cardId);
    return true;
  }

  function navigateStudySession(session, direction) {
    if (!session || ![-1, 1].includes(direction)) return false;
    if (direction < 0) {
      if (session.historyIndex <= 0) return false;
      session.historyIndex--;
      session.currentCardId = session.historyCardIds[session.historyIndex];
      return true;
    }
    const nextCardId = getNextStudyCardId(session);
    return nextCardId ? visitStudyCard(session, nextCardId) : false;
  }

  // Mixes only what still lies ahead: the current card, unless it is already
  // answered, and the unanswered cards after it. Past cards keep their place.
  function shuffleStudyCards(session, random = Math.random) {
    if (!session) return false;
    const currentId = session.currentCardId;
    const answered = id => getStudyResult(session, id) !== null;
    const past = new Set(session.historyCardIds.slice(0, session.historyIndex));
    const unanswered = session.cards.filter(card => !answered(card.id));
    let ahead = unanswered.filter(card => card.id === currentId || !past.has(card.id));
    // Once every card was shown, the skipped ones are what comes next.
    if (!ahead.some(card => card.id !== currentId)) ahead = unanswered;
    if (ahead.length < 2) return false;

    // Fisher-Yates: every order is equally likely.
    for (let index = ahead.length - 1; index > 0; index--) {
      const target = Math.floor(random() * (index + 1));
      [ahead[index], ahead[target]] = [ahead[target], ahead[index]];
    }
    // Show another card, so that the button visibly does something. All orders
    // that start with another card stay equally likely.
    if (ahead[0].id === currentId) {
      const target = 1 + Math.floor(random() * (ahead.length - 1));
      [ahead[0], ahead[target]] = [ahead[target], ahead[0]];
    }

    const aheadIds = new Set(ahead.map(card => card.id));
    session.cards = session.cards.filter(card => !aheadIds.has(card.id)).concat(ahead);
    session.cards.forEach((card, index) => session.indexByCardId.set(card.id, index));
    // An answered card stays open with its feedback. The mix starts after it.
    const openId = answered(currentId) ? currentId : ahead[0].id;
    const history = [];
    for (const id of session.historyCardIds) {
      if (id !== openId && !aheadIds.has(id) && history.at(-1) !== id) history.push(id);
    }
    history.push(openId);
    session.historyCardIds = history;
    session.historyIndex = history.length - 1;
    session.visitedCardIds = new Set(history);
    session.currentCardId = openId;
    return true;
  }

  function setStudyAnswer(session, cardId, answer) {
    if (!session?.resultsByCardId || !Object.hasOwn(session.resultsByCardId, cardId) || typeof answer !== 'boolean') return null;
    const previous = session.resultsByCardId[cardId];
    if (previous !== answer) {
      if (previous === true) session.knownCount--;
      if (previous === false) session.missedCount--;
      if (answer) session.knownCount++;
      else session.missedCount++;
      session.resultsByCardId[cardId] = answer;
    }
    return previous;
  }

  // Only the first written answer to a card counts in a round.
  function markCardWritten(session, cardId) {
    if (session.writtenCardIds.has(cardId)) return false;
    session.writtenCardIds.add(cardId);
    return true;
  }

  function getCardProgress(card) {
    const attempts = Math.max(count(card.attemptCount), count(card.correctCount) + count(card.incorrectCount));
    const state = !attempts ? 'new' : count(card.correctCount) >= 2 && count(card.correctCount) > count(card.incorrectCount) ? 'secure' : 'practice';
    return { attempts, state };
  }

  function getSetProgress(cards) {
    const progress = { total: cards.length, secure: 0, practice: 0, new: 0, percentage: 0 };
    for (const card of cards) progress[getCardProgress(card).state]++;
    progress.percentage = progress.total ? Math.round(progress.secure / progress.total * 100) : 0;
    return progress;
  }

  // Only replace collections affected by clearing a deck. Completed rounds
  // stay in the history, but must not become the score of a refilled deck.
  function withoutSetCards(library, setId) {
    const studySessions = { ...library.studySessions };
    delete studySessions[setId];
    return {
      cards: library.cards.filter(card => card.setId !== setId),
      sets: library.sets.map(set => set.id === setId ? { ...set, lastFullRound: null } : set),
      studySessions
    };
  }

  function resetSetProgress(library, setId) {
    if (!isRecord(library) || typeof setId !== 'string') return 0;
    let resetCount = 0;
    for (const card of records(library.cards)) {
      if (card.setId !== setId) continue;
      card.correctCount = 0;
      card.incorrectCount = 0;
      card.attemptCount = 0;
      card.lastReviewedAt = null;
      card.nextReviewAt = null;
      resetCount++;
    }
    const set = library.sets?.find(item => item.id === setId);
    if (set) set.lastFullRound = null;
    if (isRecord(library.studySessions)) delete library.studySessions[setId];
    return resetCount;
  }

  function roundPercentage(known, total) {
    if (!total) return 0;
    return known === total ? 100 : Math.min(99, Math.round(100 * known / total));
  }

  function getLastFullRound(set) {
    const round = set?.lastFullRound;
    if (!Number.isSafeInteger(round?.cardCount) || round.cardCount <= 0 ||
        !Number.isSafeInteger(round.known) || round.known < 0 || round.known > round.cardCount) return null;
    return { known: round.known, cardCount: round.cardCount, percentage: roundPercentage(round.known, round.cardCount) };
  }

  function rememberFullRound(set, cards, record, summary) {
    if (!set || record.isRetry || !cards.length || summary.evaluated !== cards.length ||
        record.cardIds.length !== cards.length) return;
    const reviewedIds = new Set(record.cardIds);
    if (cards.every(card => reviewedIds.has(card.id))) {
      set.lastFullRound = { known: summary.known, cardCount: cards.length };
    }
  }

  // Older history saved totals but no card IDs or round type. Only recover a
  // score when each current card can be traced to that completed session.
  function restoreLegacyRoundScores(library) {
    const candidates = new Map();
    for (const entry of library.studyHistory) {
      if (entry.isRetry !== undefined || !(entry.cardCount > 0) || entry.unrated !== 0 ||
          entry.evaluated !== entry.cardCount || entry.known + entry.missed !== entry.cardCount ||
          !Number.isSafeInteger(entry.known) || entry.known < 0 || entry.known > entry.cardCount ||
          !entry.startedAt || !entry.completedAt) continue;
      const newest = candidates.get(entry.setId);
      if (!newest || entry.completedAt > newest.completedAt) candidates.set(entry.setId, entry);
    }
    if (!candidates.size) return;
    const cardsBySet = new Map();
    for (const card of library.cards) {
      if (!candidates.has(card.setId)) continue;
      if (!cardsBySet.has(card.setId)) cardsBySet.set(card.setId, []);
      cardsBySet.get(card.setId).push(card);
    }
    for (const set of library.sets) {
      if (Object.hasOwn(set, 'lastFullRound')) continue;
      const entry = candidates.get(set.id), cards = cardsBySet.get(set.id);
      if (cards?.length && cards.length === entry.cardCount && cards.every(card =>
        card.lastReviewedAt >= entry.startedAt && card.lastReviewedAt <= entry.completedAt)) {
        set.lastFullRound = { known: entry.known, cardCount: entry.cardCount };
      }
    }
  }

  function summarizeResults(results) {
    let known = 0, missed = 0;
    for (const result of results) {
      if (result === true) known++;
      else if (result === false) missed++;
    }
    const unrated = results.length - known - missed;
    const evaluated = known + missed;
    return { known, missed, unrated, evaluated, percentage: roundPercentage(known, evaluated) };
  }

  function summarizeSession(session, completedAt) {
    return {
      id: session.id,
      setId: session.setId,
      startedAt: session.startedAt,
      completedAt,
      isRetry: session.isRetry === true,
      cardCount: session.cardIds.length,
      ...summarizeResults(session.results)
    };
  }

  function nextUnratedIndex(results, currentIndex) {
    for (let step = 1; step < results.length; step++) {
      const index = (currentIndex + step) % results.length;
      if (results[index] === null) return index;
    }
    return -1;
  }

  const api = { normalizeLibrary, getLibrarySiblings, reorderLibraryItems, createMoveDestinationCheck, canMoveLibraryItem, moveLibraryItem, nextLibraryPosition, withoutLibraryFolder, getFolderDescendantIds, nextCardPosition, moveCardInOrder, createImportedCards, createCopiedCards, nextSetName, swapSetCardSides, lastAnswerWasMissed, recordCardAnswer, updateCardAnswer, createStudySession, serializeStudySession, getStudyResults, getStudyResult, getStudyCurrentIndex, getStudyCard, getNextStudyCardId, visitStudyCard, navigateStudySession, shuffleStudyCards, setStudyAnswer, markCardWritten, getCardProgress, getSetProgress, getLastFullRound, rememberFullRound, restoreLegacyRoundScores, withoutSetCards, resetSetProgress, summarizeResults, summarizeSession, nextUnratedIndex };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof globalThis !== 'undefined') globalThis.WortwerkModel = api;
})();
