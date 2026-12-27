import { importLineSeparator, isGap, verbImportFields, verbImportLines } from './verb-import.mjs';

export const englishVerbExample = 'fahren | drive | drove | driven | driving | drives';
export const englishVerbFields = [
  ['infinitive', 'Infinitive'],
  ['past', 'Simple Past'],
  ['participle', 'Past Participle'],
  ['ing', '-ing Form'],
  ['thirdPerson', 'Present Simple (he/she/it)'],
];
const prefix = '@en-verb:1 ';
const ingForm = /^\p{L}[\p{L}'’-]*ing(?:\s|$)/iu;

export function looksLikeEnglishVerb(fields) {
  return fields.length >= 5 && fields.length <= 7 && ingForm.test(fields[4]);
}

// A dash marks a form that does not exist, e.g. «can | could | – | – | can».
const isDash = field => field !== '' && isGap(field);

// Without an -ing form the row is less distinctive. Use this only when no other format matches.
export function looksLikeEnglishVerbWithoutIng(fields) {
  return fields.length === 6 && !isGap(fields[0]) && !isGap(fields[1]) && isDash(fields[4]);
}

// The table, screen reader and pronunciation menu use the same five examples.
export function englishVerbTenses(verb) {
  const perfect = auxiliary => verb.participle && auxiliary + ' ' + verb.participle;
  return [
    { label: 'Simple past', forms: [['I', verb.pastI]] },
    { label: 'Present simple', forms: [['I', verb.present], ['he', verb.thirdPerson]] },
    { label: 'Present perfect', forms: [['I', perfect('have')], ['he', perfect('has')]] },
  ].map(({ label, forms }) => ({ label, forms: forms.filter(([, form]) => form) }));
}

export function formatEnglishVerbSide(verb) {
  return prefix + englishVerbFields.map(([key]) => verb[key] || '—').join(' | ');
}

export function validateEnglishVerbSide(value) {
  const fields = value.split('|').map(field => field.trim().normalize('NFC'));
  if (fields.length !== englishVerbFields.length || importLineSeparator.test(value)) {
    return { reason: 'Pro Verb braucht es sechs Felder in einer Zeile, getrennt durch |.' };
  }
  const verb = { language: 'en' };
  for (const [index, [key, label]] of englishVerbFields.entries()) {
    const field = fields[index];
    if (key !== 'infinitive' && isDash(field)) {
      verb[key] = '';
      continue;
    }
    if (!/\p{L}/u.test(field)) {
      return { reason: `Bitte fülle «${label}» aus.` + (key === 'infinitive' ? '' : ' Gibt es die Form nicht, setze einen Strich (–).') };
    }
    verb[key] = field;
  }
  verb.infinitive = verb.infinitive.replace(/^to\s+/iu, '');
  verb.past = verb.past.replace(/^I\s+/iu, '');
  verb.thirdPerson = verb.thirdPerson.replace(/^(?:he\s*\/\s*she\s*\/\s*it|he|she|it)\s+/iu, '');
  if (verb.ing && !ingForm.test(verb.ing)) return { reason: 'Prüfe die -ing Form im fünften Feld, zum Beispiel «driving» oder «getting up».' };

  // Only the base forms are stored. Derive the examples again after every edit.
  const isBe = /^be(?:\s|$)/iu.test(verb.infinitive);
  verb.present = isBe ? verb.infinitive.replace(/^be/iu, 'am') : verb.infinitive;
  verb.pastI = isBe ? verb.past.replace(/^was\s*\/\s*were(?=\s|$)/iu, 'was') : verb.past;
  return { verb };
}

export function parseEnglishVerbSide(value) {
  if (typeof value !== 'string' || !value.startsWith(prefix)) return null;
  return validateEnglishVerbSide(value.slice(prefix.length)).verb ?? null;
}

export function parseEnglishVerbImport(text) {
  const rows = [];
  const errors = [];
  for (const [index, raw] of verbImportLines(text).entries()) {
    if (!raw.trim()) continue;
    const line = index + 1;
    const [front, ...fields] = verbImportFields(raw);
    const { verb, reason } = validateEnglishVerbSide(fields.join('|'));
    if (isGap(front) || !verb) {
      errors.push({ line, text: raw, reason: isGap(front) ? 'Die deutsche Bedeutung fehlt.' : reason });
      continue;
    }
    rows.push({ line, front, back: formatEnglishVerbSide(verb), englishSide: 'back' });
  }
  return { rows, errors };
}
