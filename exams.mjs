const records = value => Array.isArray(value) ? value.filter(item => item && typeof item === 'object' && !Array.isArray(item)) : [];
const text = value => typeof value === 'string' ? value.trim() : '';

export const isExam = folder => Boolean(folder && typeof folder === 'object' && folder.kind === 'exam');

// Calendar ordinals avoid both DST-length days and UTC shifts of a local date.
function calendarDay(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text(value));
  if (!match) return null;
  const [, yearText, monthText, dayText] = match;
  const year = Number(yearText), month = Number(monthText), day = Number(dayText);
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(0, 0, 0, 0);
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? date.getTime() / 86_400_000 : null;
}

function todayDay(today) {
  if (typeof today === 'string') return calendarDay(today);
  if (!(today instanceof Date) || !Number.isFinite(today.getTime())) return null;
  return calendarDay(`${String(today.getFullYear()).padStart(4, '0')}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`);
}

export function examDateStatus(value, today = new Date()) {
  const date = calendarDay(value), current = todayDay(today);
  if (date === null || current === null) return { label: 'Datum fehlt', state: 'invalid', days: null };
  const days = date - current;
  return {
    days,
    state: days === 0 ? 'today' : days > 0 ? 'upcoming' : 'past',
    label: days === 0 ? 'Heute' : days === 1 ? 'Morgen' : days === -1 ? 'Gestern' : days > 0 ? `In ${days} Tagen` : `Vor ${-days} Tagen`
  };
}

export function sortedExams(library, { subjectId = null, today = new Date() } = {}) {
  return records(library?.folders).filter(folder => isExam(folder) && (!subjectId || folder.subjectId === subjectId))
    .map((item, index) => ({ item, index, days: examDateStatus(item.examDate, today).days }))
    .sort((left, right) => {
      const group = days => days === null ? 2 : days < 0 ? 1 : 0;
      const section = group(left.days) - group(right.days);
      if (section) return section;
      if (left.days !== null && right.days !== null) {
        const order = left.days < 0 ? right.days - left.days : left.days - right.days;
        if (order) return order;
      }
      return left.index - right.index;
    }).map(({ item }) => item);
}

// Scope the index to one render, so moving a deck or changing a link is
// immediately reflected in the next view. A page may contain hundreds of exams.
export function createExamSetLookup(library) {
  const available = new Map(), order = new Map(), children = new Map(), byFolder = new Map();
  function append(groups, key, item) {
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  for (const folder of records(library?.folders)) {
    if (folder.parentId) append(children, folder.parentId, folder);
  }
  for (const set of records(library?.sets)) {
    if (!available.has(set.id)) order.set(set.id, available.size);
    available.set(set.id, set);
  }
  for (const set of available.values()) {
    if (set.folderId) append(byFolder, set.folderId, set);
  }

  return function lookup(exam) {
    if (!isExam(exam) || !exam.id || !exam.subjectId) return [];
    // Explicit links survive a subject change. Nested material must belong
    // to this exam's subject and remain in its folder tree.
    const linked = Array.isArray(exam.examSetIds) ? exam.examSetIds : [];
    const included = new Set(linked.filter(id => available.has(id)));
    const within = new Set([exam.id]), nested = [];
    for (const id of within) {
      for (const child of children.get(id) || []) {
        if (child.subjectId === exam.subjectId) within.add(child.id);
      }
      for (const set of byFolder.get(id) || []) {
        if (set.subjectId === exam.subjectId) nested.push(set.id);
      }
    }
    // Preserve the original library order even across different subfolders.
    nested.sort((a, b) => order.get(a) - order.get(b));
    for (const id of nested) included.add(id);
    if (!Array.isArray(exam.examSetOrder)) return Array.from(included, id => available.get(id));
    const ids = new Set(exam.examSetOrder.filter(id => included.has(id)));
    for (const id of included) ids.add(id);
    return Array.from(ids, id => available.get(id));
  };
}

export function examSets(library, exam) {
  return createExamSetLookup(library)(exam);
}

export function reorderedExamSetIds(sets, id, targetId, placement) {
  if (id === targetId || !['before', 'after'].includes(placement)) return null;
  const ids = sets.map(set => set.id);
  const from = ids.indexOf(id), target = ids.indexOf(targetId);
  if (from < 0 || target < 0) return null;
  const to = target - Number(from < target) + Number(placement === 'after');
  if (from === to) return null;
  ids.splice(from, 1);
  ids.splice(to, 0, id);
  return ids;
}

// Build an isolated organisation plan using the same validated folder move as
// drag and drop. The caller persists its location changes atomically before
// adopting the new records; cards, sessions and referenced decks are untouched.
export function planExamSubjectChange(library, examId, subjectId, libraryModel) {
  const fail = error => ({ value: null, changed: false, error });
  const exam = records(library?.folders).find(item => item.id === examId);
  if (!isExam(exam)) return fail('Dieser Test ist nicht mehr verfügbar. Lade die Testübersicht neu.');
  if (!records(library?.subjects).some(item => item.id === subjectId)) return fail('Wähle ein Fach aus.');
  if (exam.subjectId === subjectId) return { value: library, changed: false, error: null };
  if (typeof libraryModel?.canMoveLibraryItem !== 'function' || typeof libraryModel?.moveLibraryItem !== 'function') {
    return fail('Fachwechsel fehlgeschlagen. Lade die App neu.');
  }
  // organise_library persists locations only. A local timestamp here would
  // produce a fictitious revision for recovery if the metadata save fails.
  const options = { type: 'folder', id: examId, subjectId, folderId: null };
  if (!libraryModel.canMoveLibraryItem(library, options)) {
    return fail('Die Testunterlagen konnten nicht verschoben werden. Lade deine Bibliothek neu.');
  }
  const cloneRecords = collection => (Array.isArray(collection) ? collection : []).map(item =>
    item && typeof item === 'object' && !Array.isArray(item) ? { ...item } : item);
  const value = { ...library, folders: cloneRecords(library.folders), sets: cloneRecords(library.sets) };
  if (!libraryModel.moveLibraryItem(value, options)) return fail('Fachwechsel fehlgeschlagen. Versuche es erneut.');
  return { value, changed: true, error: null };
}

export function validateExamInput(input, library) {
  const fail = error => ({ value: null, error });
  if (!input || typeof input !== 'object') return fail('Ergänze die Angaben zum Test.');
  const name = text(input.name), subjectId = text(input.subjectId), examDate = text(input.examDate);
  if (!name || name.length > 100) return fail('Gib einen Testnamen mit höchstens 100 Zeichen ein.');
  if (!records(library?.subjects).some(subject => subject.id === subjectId)) return fail('Wähle ein Fach aus.');
  if (calendarDay(examDate) === null) return fail('Gib ein gültiges Datum für den Test ein.');
  if (input.examNotes != null && typeof input.examNotes !== 'string') return fail('Gib deine Notizen als Text ein.');
  const examNotes = text(input.examNotes);
  if (examNotes.length > 20_000) return fail('Die Notizen dürfen höchstens 20’000 Zeichen enthalten.');

  if (input.examLinks != null && !Array.isArray(input.examLinks)) return fail('Prüfe die Links zu deinen Lernunterlagen.');
  const links = input.examLinks || [];
  if (links.length > 50) return fail('Du kannst pro Test höchstens 50 Links speichern.');
  const examLinks = [], linkIds = new Set();
  for (const link of links) {
    if (!link || typeof link !== 'object') return fail('Prüfe die Links zu deinen Lernunterlagen.');
    const title = text(link.title), url = text(link.url);
    if (title.length > 100 || url.length > 2048) return fail('Linktitel dürfen höchstens 100 und Linkadressen höchstens 2’048 Zeichen enthalten.');
    let parsed;
    try { parsed = new URL(url); } catch { return fail('Verwende für Links eine vollständige Adresse mit https:// oder http://.'); }
    if (!['https:', 'http:'].includes(parsed.protocol) || parsed.username || parsed.password) return fail('Verwende ausschliesslich Weblinks mit https:// oder http:// ohne Zugangsdaten in der Adresse.');
    const id = text(link.id) || parsed.href;
    if (linkIds.has(id)) return fail('Jeder Link muss eine eigene Kennung haben.');
    linkIds.add(id);
    examLinks.push({ id, title: title || parsed.hostname, url: parsed.href });
  }

  if (input.examSetIds != null && !Array.isArray(input.examSetIds)) return fail('Wähle die Lernstapel über die Liste aus.');
  const sets = new Set(records(library?.sets).map(set => set.id));
  const examSetIds = [];
  for (const id of input.examSetIds || []) {
    if (typeof id !== 'string' || !sets.has(id)) return fail('Ein ausgewählter Stapel ist nicht mehr verfügbar. Prüfe deine Auswahl.');
    if (!examSetIds.includes(id)) examSetIds.push(id);
  }
  return { value: { name, subjectId, parentId: null, kind: 'exam', examDate, examNotes, examLinks, examSetIds }, error: null };
}
