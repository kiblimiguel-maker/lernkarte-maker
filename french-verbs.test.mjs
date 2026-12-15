import assert from 'node:assert/strict';
import model from './model.js';
import { frenchVerbCardMarkup } from './french-verb-card.mjs';
import {
  detectImportFormat,
  formatFrenchVerbSide,
  frenchVerbExample,
  frenchVerbPrompt,
  parseFrenchVerbImport,
  parseFrenchVerbSide,
  validateFrenchVerbSide,
} from './french-verbs.mjs';

const courir = {
  infinitive: 'courir', stem: 'cour-', futureStem: 'courr', auxiliary: 'avoir', participle: 'couru',
  forms: [
    { pronoun: 'je', separator: ' ', form: 'cours' },
    { pronoun: 'tu', separator: ' ', form: 'cours' },
    { pronoun: 'il / elle / on', separator: ' ', form: 'court' },
    { pronoun: 'nous', separator: ' ', form: 'courons' },
    { pronoun: 'vous', separator: ' ', form: 'courez' },
    { pronoun: 'ils / elles', separator: ' ', form: 'courent' },
  ],
};

const { rows, errors } = parseFrenchVerbImport(frenchVerbExample);
const courirFields = frenchVerbExample.slice(frenchVerbExample.indexOf('|') + 1).trim();
assert.deepEqual(errors, []);
assert.equal(rows[0].front, 'rennen / laufen');
assert.equal(rows[0].back, `@fr-verb:2 ${courirFields}`);
assert.deepEqual(parseFrenchVerbSide(rows[0].back), courir);
assert.equal(parseFrenchVerbSide(courirFields), null);
assert.deepEqual(validateFrenchVerbSide(courirFields).verb, courir);

const irregular = 'ausgehen | sortir || ÊTRE/AVOIR | sorti | je\u00a0sors | tu sors | il/elle/on sort | nous sortons | vous sortez | ils/elles sortent';
const reflexive = 'sich anziehen | s’habiller | habill- | ÊTRE | habillé | je m’habille | tu t’habilles | elle s’habille | nous nous habillons | vous vous habillez | elles s’habillent';
const vowel = 'lieben | aimer | aim- | avoir | aimé | j’aime | tu aimes | il aime | nous aimons | vous aimez | ils aiment';
assert.equal(detectImportFormat(`\uFEFF\r\n${frenchVerbExample}\u2028${vowel}`), 'french-verbs');
assert.equal(detectImportFormat(irregular), 'french-verbs');
assert.deepEqual(parseFrenchVerbImport(irregular.replace('ÊTRE', 'E\u0302TRE')), parseFrenchVerbImport(irregular),
  'pasted auxiliaries with decomposed accents are equivalent');
assert.equal(detectImportFormat(frenchVerbExample.replace(' | couru', '')), 'french-verbs');
assert.equal(detectImportFormat(frenchVerbExample.replace(' | avoir | ', ' | aller | ')), 'french-verbs');
assert.equal(detectImportFormat(frenchVerbExample.replace(' | ils / elles courent', '')), 'french-verbs');
assert.equal(detectImportFormat('rennen | courir | cour- | avoir'), 'french-verbs');
assert.equal(detectImportFormat('viele Wörter = plusieurs mots ((mot | mots))'), 'vocabulary');
assert.equal(detectImportFormat(`Pipe-Syntax = ${frenchVerbExample}`), 'vocabulary');
assert.equal(detectImportFormat(frenchVerbExample.replace('je cours', 'je cours = ich renne')), 'french-verbs');
assert.equal(detectImportFormat('eins | zwei | drei | vier | fünf | sechs | sieben | acht | neun | zehn | elf'), null);
assert.equal(detectImportFormat('   \n'), null);
const mixedImport = `der Hund = le chien\n${frenchVerbExample}`;
assert.equal(detectImportFormat(mixedImport), 'french-verbs');
assert.equal(parseFrenchVerbImport(mixedImport).errors[0].line, 1);
const fence = '\x60'.repeat(3);
const fencedImport = `\n${fence}text\n${frenchVerbExample}\nfalsche Zeile\n${fence}\n`;
assert.equal(detectImportFormat(fencedImport), 'french-verbs');
assert.deepEqual(parseFrenchVerbImport(fencedImport), {
  rows: [{ ...rows[0], line: 3 }],
  errors: [{ line: 4, text: 'falsche Zeile', reason: 'Eine Verbzeile braucht zwölf Felder, getrennt durch |. Das frühere Format mit elf Feldern ist ebenfalls möglich.' }],
});
assert.equal(parseFrenchVerbImport(`${fence}text\n${frenchVerbExample}`).errors[0].line, 1);

const multiple = parseFrenchVerbImport(`\uFEFF${irregular}\r\n\u2028${reflexive}\u2029${vowel}`);
assert.deepEqual(multiple.errors, []);
assert.deepEqual(multiple.rows.map(row => [row.line, row.front]), [[1, 'ausgehen'], [3, 'sich anziehen'], [4, 'lieben']]);
const sortir = parseFrenchVerbSide(multiple.rows[0].back);
assert.equal(sortir.stem, 'sort-');
assert.equal(sortir.auxiliary, 'avoir / être');
assert.equal(sortir.forms[2].pronoun, 'il / elle / on');
assert.equal(formatFrenchVerbSide(sortir), multiple.rows[0].back);
const habiller = parseFrenchVerbSide(multiple.rows[1].back);
assert.equal(habiller.infinitive, 's’habiller');
assert.equal(habiller.auxiliary, 'être');
assert.equal(habiller.forms[3].form, 'nous habillons');
const aller = 'gehen | aller | — | être | allé | je vais | tu vas | il va | nous allons | vous allez | ils vont';
const tenir = 'halten | tenir | — | avoir | tenu | je tiens | tu tiens | il tient | nous tenons | vous tenez | ils tiennent';
const etre = 'sein | être | — | avoir | été | je suis | tu es | il est | nous sommes | vous êtes | ils sont';
const manger = 'essen | manger | — | avoir | mangé | je mange | tu manges | il mange | nous mangeons | vous mangez | ils mangent';
const derivedStems = parseFrenchVerbImport([aller, tenir, etre, manger, reflexive.replace('habill-', '—')].join('\n'));
assert.deepEqual(derivedStems.errors, []);
assert.deepEqual(derivedStems.rows.map(row => row.back.split(' | ')[1]), ['all-', 'ten-', 'ét-', 'mange-', 'habill-']);
const oldAller = '@fr-verb:1 ' + aller.slice(aller.indexOf('|') + 2);
assert.match(frenchVerbCardMarkup(parseFrenchVerbSide(oldAller), 'gehen'), /Stamm imparfait<\/span><span>all-<\/span>/);
assert.equal(parseFrenchVerbSide(oldAller.replace('nous allons', '—')).stem, '');
assert.equal(parseFrenchVerbSide(oldAller.replace(' | — | ', ' | ir- | ')).stem, 'ir-');

// The i of the imparfait ending -ions / -iez was accidentally included in the stem.
const remplir = 'füllen | remplir | remplissi- | remplir | avoir | rempli | je remplis | tu remplis | il / elle / on remplit | nous remplissons | vous remplissez | ils / elles remplissent';
const correctedRemplir = remplir.replace('remplissi-', 'rempliss-');
const remplirSide = remplir.slice(remplir.indexOf('|') + 2);
const legacyRemplir = remplirSide.replace(' | remplir |', ' |');
const readyRemplir = parseFrenchVerbImport(remplir);
assert.deepEqual(readyRemplir.errors, []);
assert.deepEqual(readyRemplir, parseFrenchVerbImport(correctedRemplir));
assert.equal(readyRemplir.rows[0].back, '@fr-verb:2 ' + remplirSide.replace('remplissi-', 'rempliss-'));
assert.equal(validateFrenchVerbSide(remplirSide).verb.stem, 'rempliss-');
assert.equal(parseFrenchVerbSide('@fr-verb:2 ' + remplirSide).stem, 'rempliss-');
assert.equal(parseFrenchVerbSide('@fr-verb:1 ' + legacyRemplir).stem, 'rempliss-');
assert.deepEqual(parseFrenchVerbImport('füllen | ' + legacyRemplir), readyRemplir);

const extraStemCases = [
  ['beenden | finir | FINISSI‑ | avoir | fini | je finis | tu finis | il finit | nous finissons | vous finissez | ils finissent', 'finiss-'],
  ['sich freuen | se réjouir | réjouissi- | être | réjoui | je me réjouis | tu te réjouis | il se réjouit | nous nous réjouissons | vous vous réjouissez | ils se réjouissent', 'réjouiss-'],
  ['studieren | étudier | étudi- | avoir | étudié | j’étudie | tu étudies | il étudie | nous étudions | vous étudiez | ils étudient', 'étudi-'],
  ['lachen | rire | ri- | avoir | ri | je ris | tu ris | il rit | nous rions | vous riez | ils rient', 'ri-'],
];
const stemBatch = parseFrenchVerbImport(extraStemCases.map(([source]) => source).join('\n'));
assert.deepEqual(stemBatch.errors, []);
assert.deepEqual(stemBatch.rows.map(row => parseFrenchVerbSide(row.back).stem), extraStemCases.map(([, stem]) => stem));
assert.equal(parseFrenchVerbImport(remplir.replace('vous remplissez', '—')).errors[0].correction, correctedRemplir.replace('vous remplissez', '—'));
assert.match(parseFrenchVerbImport(remplir.replace('vous remplissez', 'vous remplissiez')).errors[0].reason, /nous- und vous-Form/);
assert.equal(parseFrenchVerbImport(remplir.replace('remplissi-', 'remplir-')).errors[0].correction, correctedRemplir);

const wrongStem = tenir.replace('tenir | —', 'tenir | tiendr-');
const stemError = parseFrenchVerbImport(wrongStem).errors[0];
assert.match(stemError.reason, /Imparfait-Stamm.*tiendr-.*ten-/u);
assert.equal(stemError.correction, tenir.replace('tenir | —', 'tenir | ten-'));
assert.deepEqual(parseFrenchVerbImport(stemError.correction), { rows: [{ ...derivedStems.rows[1], line: 1 }], errors: [] });

const incompatibleForms = wrongStem.replace('nous tenons', 'nous tiendrons');
const formError = parseFrenchVerbImport(incompatibleForms).errors[0];
assert.match(formError.reason, /nous- und vous-Form/u);
assert.equal(formError.correction, undefined);
const oldIncompatibleForms = oldAller.replace('nous allons', 'nous irons');
assert.equal(parseFrenchVerbSide(oldIncompatibleForms).stem, '');

const stemCases = [
  [tenir.replace('tenir | —', 'tenir | TEN‑'), 'TEN‑'],
  [etre.replace('être | —', 'être | somm-'), 'ét-'],
  [manger.replace('manger | —', 'manger | mang-'), 'mang-'],
  ['beginnen | commencer | commenc- | avoir | commencé | je commence | tu commences | il commence | nous commençons | vous commencez | ils commencent', 'commenc-'],
  ['sich setzen | s’asseoir | assoy- | être | assis | je m’assieds | tu t’assieds | il s’assied | nous nous asseyons | vous vous asseyez | ils s’asseyent', 'assoy-'],
  ['sich erinnern | se souvenir | — | être | souvenu | je me souviens | tu te souviens | il se souvient | nous nous en souvenons | vous vous en souvenez | ils se souviennent', 'souven-'],
  ['tun | faire | — | avoir | fait | je fais | tu fais | il fait | nous faisons | vous faites | ils font', 'fais-'],
  [tenir.replace('tenir | —', 'tenir | ten-').replace('nous tenons', '—'), 'ten-'],
];
for (const [source, expected] of stemCases) {
  const result = parseFrenchVerbImport(source);
  const ready = result.errors[0]?.correction ? parseFrenchVerbImport(result.errors[0].correction) : result;
  assert.deepEqual(ready.errors, []);
  assert.equal(parseFrenchVerbSide(ready.rows[0].back).stem, expected);
}
const aimer = parseFrenchVerbSide(multiple.rows[2].back);
assert.deepEqual(aimer.forms[0], { pronoun: 'j’', separator: '', form: 'aime' });
assert.deepEqual(parseFrenchVerbSide(multiple.rows[2].back.replace('j’aime', "j'aime")).forms[0], {
  pronoun: "j'", separator: '', form: 'aime',
});

const lance = 'werfen | lancer | lanc- | avoir | lancé | lance | tu lances | il / elle / on lance | nous lançons | vous lancez | ils / elles lancent';
const inquieter = "beunruhigen | inquiéter | inquiét- | avoir | inquiété | m'inquiète | tu t'inquiètes | il / elle / on s'inquiète | nous nous inquiétons | vous vous inquiétez | ils / elles s'inquiètent";
const falloir = 'man muss | falloir | — | avoir | fallu | — | — | il faut | — | — | —';
const reportedRows = parseFrenchVerbImport(`${lance}\n${inquieter}\n${falloir}`);
assert.deepEqual(reportedRows.rows.map(row => row.line), [1, 3]);
assert.equal(parseFrenchVerbSide(reportedRows.rows[0].back).forms[0].pronoun, 'je');
assert.match(reportedRows.rows[0].back, /je lance/);
const impersonal = parseFrenchVerbSide(reportedRows.rows[1].back);
assert.deepEqual(impersonal.forms.map(({ pronoun, separator, form }) => pronoun + separator + form),
  ['', '', 'il faut', '', '', '']);
assert.equal(formatFrenchVerbSide(impersonal), reportedRows.rows[1].back);
assert.equal(impersonal.stem, 'fall-');
assert.match(frenchVerbCardMarkup(impersonal, 'man muss'), /il <strong>faut<\/strong>/);
assert.equal(detectImportFormat(falloir), 'french-verbs');
assert.equal(reportedRows.errors.length, 1);
assert.equal(reportedRows.errors[0].line, 2);
assert.match(reportedRows.errors[0].reason, /reflexiv/);
const corrected = reportedRows.errors[0].correction;
assert.equal(corrected, 'beunruhigen | inquiéter | inquiét- | avoir | inquiété | j’inquiète | tu inquiètes | il / elle / on inquiète | nous inquiétons | vous inquiétez | ils / elles inquiètent');
assert.equal(parseFrenchVerbImport([lance, corrected, falloir].join('\n')).rows.length, 3);
assert.equal(parseFrenchVerbImport(frenchVerbExample.replace('je cours', '—')).errors.length, 0);
assert.equal(parseFrenchVerbImport(frenchVerbExample.replace('je cours', 'je')).errors.length, 1);
assert.equal(parseFrenchVerbImport(frenchVerbExample.replace('je cours', 'tu cours')).errors.length, 1);
assert.equal(parseFrenchVerbImport(frenchVerbExample.replace('je cours', 'nicht angegeben')).errors.length, 1);
assert.match(parseFrenchVerbImport(vowel.replace('j’aime', 'aime')).rows[0].back, /j’aime/);
assert.match(parseFrenchVerbImport(reflexive.replace('je m’habille', 'm’habille')).rows[0].back, /je m’habille/);
assert.match(parseFrenchVerbImport(reflexive.replace('ÊTRE', 'avoir')).errors[0].correction, /s’habiller \| habill- \| être/);
assert.ok(frenchVerbPrompt.includes(falloir.replace('falloir | —', 'falloir | fall- | faudr')));
const pleuvoir = 'regnen | pleuvoir | — | avoir | plu | — | — | il pleut | — | — | —';
const listWithWeatherVerb = parseFrenchVerbImport([...Array(108).fill(frenchVerbExample), falloir, frenchVerbExample, pleuvoir].join('\n'));
assert.equal(listWithWeatherVerb.rows.length, 111);
assert.deepEqual(listWithWeatherVerb.errors, []);
assert.equal(listWithWeatherVerb.rows[108].front, 'man muss');
const weatherCard = listWithWeatherVerb.rows[110];
assert.equal(weatherCard.line, 111);
assert.equal(weatherCard.front, 'regnen');
assert.equal(parseFrenchVerbSide(weatherCard.back).stem, 'pleuv-');
assert.match(frenchVerbCardMarkup(parseFrenchVerbSide(weatherCard.back), 'regnen'), /il <strong>pleut<\/strong>/);
assert.deepEqual(parseFrenchVerbImport(pleuvoir.replaceAll('—', '−')).rows[0], { ...weatherCard, line: 1 });
assert.deepEqual(parseFrenchVerbImport(pleuvoir.replaceAll('—', '\u200b-\u2060')).rows[0], { ...weatherCard, line: 1 });
assert.deepEqual(parseFrenchVerbImport(pleuvoir.replaceAll('—', '')).rows[0], { ...weatherCard, line: 1 });
assert.doesNotMatch(frenchVerbCardMarkup(parseFrenchVerbSide(weatherCard.back), 'regnen'), /—/);
// Pasting Markdown source can leave a hard-break backslash at the end of each line.
const withMarkdownBreak = line => line.replaceAll(' | ', '|') + '\\';
const pasted = [
  ...Array(108).fill(withMarkdownBreak(frenchVerbExample)),
  withMarkdownBreak(falloir),
  withMarkdownBreak(frenchVerbExample),
  withMarkdownBreak(pleuvoir) + '  ',
].join('\r\n');
assert.equal(detectImportFormat(pasted), 'french-verbs');
assert.deepEqual(parseFrenchVerbImport(pasted), listWithWeatherVerb);
const brokenLine = withMarkdownBreak(pleuvoir.replace(/—$/u, 'tu pleus'));
assert.equal(parseFrenchVerbImport(brokenLine).errors[0].text, brokenLine);
assert.deepEqual(parseFrenchVerbImport(withMarkdownBreak(pleuvoir.replace(/—$/u, ''))).rows[0], { ...weatherCard, line: 1 });
const partialRow = 'fliehen | fuir | fuy- | - | - | je fuis | — | il fuit | nous fuyons | | ils fuient';
const partial = parseFrenchVerbImport(partialRow);
assert.equal(detectImportFormat(partialRow), 'french-verbs');
assert.deepEqual(partial.errors, []);
const partialVerb = parseFrenchVerbSide(partial.rows[0].back);
assert.equal(partialVerb.stem, 'fuy-');
assert.equal(partialVerb.auxiliary, '');
assert.equal(partialVerb.participle, '');
assert.equal(partialVerb.forms[1].form, '');
assert.equal(partialVerb.forms[3].form, 'fuyons');
assert.match(parseFrenchVerbImport(partialRow.replace('fliehen', 'FUIR')).errors[0].reason, /deutsche Bedeutung/);
assert.ok(frenchVerbPrompt.includes(pleuvoir.replace('pleuvoir | —', 'pleuvoir | pleuv- | pleuvr')));
assert.match(frenchVerbPrompt, /französischer Infinitiv \| Imparfait-Stamm/);

const invalid = parseFrenchVerbImport([
  '  der Hund = le chien  ',
  frenchVerbExample.replace('rennen / laufen', ''),
  frenchVerbExample.replace(' | avoir | ', ' | aller | '),
  frenchVerbExample.replace(' | couru | ', ' | | '),
  frenchVerbExample.replace(' | vous courez | ', ' | tu cours | '),
  frenchVerbExample,
].join('\n'));
assert.equal(invalid.errors[0].text, '  der Hund = le chien  ');
assert.deepEqual(invalid.errors.map(({ line }) => line), [1, 2, 3, 5]);
assert.match(invalid.errors[2].reason, /Hilfsverb/);
assert.match(invalid.errors.find(error => error.line === 5).reason, /vous/);
assert.deepEqual(invalid.rows.map(row => row.line), [4, 6]);
assert.deepEqual(parseFrenchVerbImport('  \n'), { rows: [], errors: [] });
assert.match(validateFrenchVerbSide(courirFields.replace('je cours', 'je')).reason, /je/);
assert.equal(parseFrenchVerbSide('le chien | un animal'), null);
assert.equal(parseFrenchVerbSide('un | deux | trois | quatre | cinq | six | sept | huit | neuf | dix'), null);
assert.equal(parseFrenchVerbSide(rows[0].back.replace('il / elle / on court', '\nil / elle / on court')), null);

const timestamp = '2026-11-12T12:00:00.000Z';
const [imported] = model.createImportedCards(rows, { setId: 'source', position: 0, timestamp, createId: () => 'original' });
const [copied] = model.createCopiedCards([imported], { setId: 'copy', timestamp, createId: () => 'copied' });
model.swapSetCardSides([imported, copied], 'copy', timestamp);
assert.deepEqual(parseFrenchVerbSide(imported.back), courir);
assert.deepEqual(parseFrenchVerbSide(copied.front), courir);
assert.equal(copied.back, 'rennen / laufen');

const markup = frenchVerbCardMarkup(courir, 'rennen / <laufen>');
assert.ok(markup.includes('<strong>rennen / &lt;laufen&gt;</strong>'));
assert.ok(markup.includes('je <strong>cours</strong></span><span role="cell">nous <strong>courons</strong>'));
assert.ok(markup.includes('il / elle / on <strong>court</strong></span><span role="cell">ils / elles <strong>courent</strong>'));

// New imports, persisted decks, and the copyable guide all describe the same columns.
const unknownStem = parseFrenchVerbSide(oldAller.replace('aller |', 'aller / partir |'));
assert.equal(unknownStem.futureStem, '');
assert.equal(unknownStem.auxiliary, 'être');
assert.equal(unknownStem.forms[3].form, 'allons');
const legacyCourir = frenchVerbExample.replace(' | courr', '');
assert.equal(detectImportFormat(legacyCourir), 'french-verbs');
assert.deepEqual(parseFrenchVerbSide('@fr-verb:1 ' + courirFields.replace(' | courr', '')), courir);
assert.deepEqual(parseFrenchVerbImport(legacyCourir), { rows, errors });
assert.equal(parseFrenchVerbSide('@fr-verb:1 ' + courirFields), null);
assert.equal(parseFrenchVerbSide('@fr-verb:2 ' + courirFields.replace(' | courr', '')), null);
assert.equal(parseFrenchVerbSide(oldAller).futureStem, 'ir');
assert.equal(habiller.futureStem, 'habiller');
assert.equal(impersonal.futureStem, 'faudr');
assert.equal(parseFrenchVerbSide(weatherCard.back).futureStem, 'pleuvr');
for (const input of ['courr-', 'COURR', '—', '']) {
  assert.deepEqual(parseFrenchVerbImport(frenchVerbExample.replace(' | courr |', ' | ' + input + ' |')), { rows, errors });
}
assert.match(parseFrenchVerbImport(frenchVerbExample.replace(' | courr |', ' | courrai |')).errors[0].reason, /Futur-simple/);
const override = 'bezahlen | payer | pay- | payer | avoir | payé | je paie | tu paies | il paie | nous payons | vous payez | ils paient';
const explicit = parseFrenchVerbImport(override).rows[0];
assert.equal(parseFrenchVerbSide(explicit.back).futureStem, 'payer');
assert.equal(formatFrenchVerbSide(parseFrenchVerbSide(explicit.back)), explicit.back);
const newCorrection = parseFrenchVerbImport(wrongStem.replace('tiendr- |', 'tiendr- | tiendr |')).errors[0].correction;
assert.equal(newCorrection, tenir.replace('tenir | —', 'tenir | ten- | tiendr'));
const examples = frenchVerbPrompt.split('\n').filter(line => line.includes(' | ') && !line.startsWith('Deutsche Bedeutung'));
assert.ok(examples.length >= 4);
for (const line of examples) {
  assert.equal(line.split('|').length, 12);
  assert.equal(detectImportFormat(line), 'french-verbs');
  assert.deepEqual(parseFrenchVerbImport(line).errors, []);
}
assert.match(markup, /Stamm futur simple/);
assert.match(markup, /class="french-verb-future">courr</);
assert.doesNotMatch(frenchVerbCardMarkup(courir, 'rennen', 'front'), /french-verb-future|french-verb-label/);
assert.doesNotMatch(frenchVerbCardMarkup({ ...courir, futureStem: '<img>' }, 'laufen'), /<img>/);
console.log('French verb import tests passed');
