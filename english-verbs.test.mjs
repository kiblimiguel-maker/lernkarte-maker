import assert from 'node:assert/strict';
import { englishVerbExample, formatEnglishVerbSide, parseEnglishVerbImport, parseEnglishVerbSide, validateEnglishVerbSide } from './english-verbs.mjs';
import { englishVerbCardMarkup } from './english-verb-card.mjs';
import { detectImportFormat, frenchVerbExample } from './french-verbs.mjs';
import { englishVerbPrompt } from './import-guide.mjs';
import { englishSpeechForms, frenchSpeechForms, resolveSpeech } from './study-speech.mjs';

const drive = {
  language: 'en', infinitive: 'drive', past: 'drove', participle: 'driven', ing: 'driving',
  thirdPerson: 'drives', present: 'drive', pastI: 'drove',
};
const stored = '@en-verb:1 drive | drove | driven | driving | drives';
assert.equal(formatEnglishVerbSide(drive), stored);
assert.deepEqual(parseEnglishVerbSide(stored), drive);
assert.equal(parseEnglishVerbSide(englishVerbExample), null);
assert.equal(parseEnglishVerbSide('@en-verb:1 incomplete'), null);
assert.equal(parseEnglishVerbSide('@en-verb:2 drive | drove | driven | driving | drives'), null);
assert.deepEqual(parseEnglishVerbImport(englishVerbExample), {
  rows: [{ line: 1, front: 'fahren', back: stored, englishSide: 'back' }], errors: [],
});

const paste = '\uFEFF~~~text\r\nfahren|to drive|I drove|driven|driving|she drives\\\u2028\nfehlen | miss | missed\n~~~';
assert.equal(detectImportFormat(paste), 'english-verbs');
const { rows, errors } = parseEnglishVerbImport(paste);
assert.equal(rows[0].line, 2);
assert.equal(rows[0].back, stored);
assert.deepEqual(errors.map(error => error.line), [4]);
assert.match(errors[0].reason, /sechs Felder/);
assert.equal(detectImportFormat(frenchVerbExample), 'french-verbs');
assert.equal(detectImportFormat('fahren = drive ((I like driving.))'), 'vocabulary');
assert.equal(detectImportFormat('fahren | drive | drove | driven | driving'), 'english-verbs');
for (const bad of [
  englishVerbExample + ' | extra',
  'Deutsch | Infinitive | Simple Past | Past Participle | -ing Form | Present Simple (he/she/it)',
  englishVerbExample.replace('driving', 'drives'),
  // The meaning and infinitive are required. An empty field is a mistake, not a missing form.
  ...[0, 1].map(i => englishVerbExample.split(' | ').with(i, '—').join(' | ')),
  ...englishVerbExample.split(' | ').map((_, i, fields) => fields.with(i, '').join(' | ')),
]) {
  const result = parseEnglishVerbImport(bad);
  assert.equal(result.rows.length, 0);
  assert.ok(result.errors[0].reason);
}
assert.ok(validateEnglishVerbSide('drive\nmore | drove | driven | driving | drives').reason);
const be = validateEnglishVerbSide('be | was / were | been | being | is').verb;
assert.equal(be.present, 'am');
assert.equal(be.pastI, 'was');
assert.equal(be.past, 'was / were');
const getUp = validateEnglishVerbSide('get up | got up | got up | getting up | gets up').verb;
assert.equal(getUp.present, 'get up');
assert.equal(getUp.pastI, 'got up');

// A dash marks a form that does not exist, as with modal verbs.
for (const dash of ['-', '–', '—']) {
  const line = `können | can | could | ${dash} | ${dash} | can`;
  assert.equal(detectImportFormat(line), 'english-verbs');
  const result = parseEnglishVerbImport(line);
  assert.deepEqual(result.errors, []);
  assert.equal(result.rows[0].back, '@en-verb:1 can | could | — | — | can');
}
const can = parseEnglishVerbSide('@en-verb:1 can | could | — | — | can');
assert.equal(can.participle, '');
assert.equal(can.ing, '');
assert.equal(formatEnglishVerbSide(can), '@en-verb:1 can | could | — | — | can');
assert.deepEqual(englishSpeechForms(can).map(({ speech }) => speech), ['could', 'I could', 'I can', 'he can']);
assert.doesNotMatch(englishVerbCardMarkup(can, 'können'), /have|has|<strong><\/strong>/);
const must = validateEnglishVerbSide('must | - | - | - | must').verb;
assert.deepEqual(englishSpeechForms(must).map(({ speech }) => speech), ['I must', 'he must']);
assert.match(validateEnglishVerbSide('can | could | | – | can').reason, /«Past Participle».*Strich/);
assert.equal(detectImportFormat('a | b | c | d | – | f\nHaus = house'), 'vocabulary');

const table = englishVerbCardMarkup(drive, 'fahren <b> &');
assert.match(table, /fahren &lt;b&gt; &amp;/);
assert.match(table, /I <strong>have driven/);
assert.match(table, /he <strong>has driven/);
assert.match(englishVerbCardMarkup(be, 'sein'), /I <strong>am/);

assert.deepEqual(resolveSpeech('auto', { backVerb: drive, subjectName: 'Französisch' }), { language:'en', side:'back' });
assert.deepEqual(resolveSpeech('auto', { frontVerb: drive }), { language:'en', side:'front' });
assert.equal(resolveSpeech('off', { backVerb: drive }), null);
assert.deepEqual(frenchSpeechForms(drive), []);
assert.deepEqual(englishSpeechForms({ forms: [] }), []);
assert.deepEqual(englishSpeechForms(drive).map(({ speech }) => speech),
  ['driving', 'drove', 'driven', 'I drove', 'I drive', 'he drives', 'I have driven', 'he has driven']);

// The selection belongs to the AI prompt. A manual list may include any verb.
for (const example of ['study → studied', 'run → running', 'she watches', 'cut → cut → cut', 'play → played']) {
  assert.ok(englishVerbPrompt.includes(example), example);
}
const samples = parseEnglishVerbImport(englishVerbPrompt.slice(englishVerbPrompt.indexOf(englishVerbExample)));
assert.deepEqual(samples.errors, []);
assert.deepEqual(samples.rows.map(row => parseEnglishVerbSide(row.back).infinitive), ['drive', 'study', 'stop', 'watch', 'get up', 'be']);
assert.equal(parseEnglishVerbImport('spielen | play | played | played | playing | plays').rows.length, 1);
console.log('English verb imports, examples, table, speech and prompt passed.');
