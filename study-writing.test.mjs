import assert from 'node:assert/strict';
import { matchWrittenAnswer, verbWritingFields } from './study-writing.mjs';
import { englishVerbExample, parseEnglishVerbImport, parseEnglishVerbSide } from './english-verbs.mjs';
import { frenchVerbExample, parseFrenchVerbImport, parseFrenchVerbSide } from './french-verbs.mjs';

assert.ok(matchWrittenAnswer('to tell someone something', 'to tell sb. sth.', 'en'));
assert.ok(matchWrittenAnswer('to look forward to sth', 'to look forward to something', 'en'));
assert.ok(matchWrittenAnswer("to catch somebody’s eye", "to catch sb.'s eye", 'en'));
assert.ok(matchWrittenAnswer('colour', 'color / colour', 'en'));
assert.ok(!matchWrittenAnswer('loose', 'lose', 'en'));
assert.ok(!matchWrittenAnswer('to tell someone', 'to tell sb. sth.', 'en'));

for (const [input, expected] of [
  ['  UNE\u00a0 route ', 'une route'],
  ['en' + ' '.repeat(20000) + 'route \t ?', 'en route?'],
  ['ve\u0302tir', 'vêtir'],
  ["À l'aéroport", 'à l’aéroport (m)'],
  ['l’entrée est payante', 'l’entrée (f) est payante'],
  ["L'école, où est-elle ?", 'L’école (f), où est‑elle\u202f?'],
  ['Qui est-ce que...?', 'Qui est-ce que … ?'],
  ['Qui est-ce que…?', 'Qui est-ce que ... ?'],
  ['Qui est-ce que ?', 'Qui est-ce que\u202f…\u202f?'],
  ['Qui est-ce que', 'Qui est-ce que ... ?'],
  ['Qui est-ce que ... ?', 'Qui est-ce que'],
  ['salut', 'bonjour, salut !'],
  ['ne...pas', 'ne … pas'],
  ['ne … pas', 'ne . . . pas'],
  ['chercher qch...?', 'chercher quelque chose'],
  ['…', '...'],
  ['les employés (m pl)', 'les employés (m pl)'],
  ['une sportive', 'un sportif / une sportive'],
  ['eine Sportlerin', 'ein Sportler / eine Sportlerin'],
  ['un employé', 'un employé (m) / une employée (f)'],
  ['sich mit jemandem austauschen', 'sich mit jdm. austauschen'],
  ['Sich mit JDM austauschen', 'sich mit jemandem austauschen'],
  ['etwas erklären', 'etw. erklären'],
  ['etw suchen', 'etwas suchen'],
  ['jemandem etwas geben', 'jmdm. etw. geben'],
  ['jemanden anrufen', 'jdn. anrufen / jdn. zurückrufen'],
  ['jmdn treffen', 'jemanden treffen'],
  ['jd. kommt', 'jemand kommt'],
  ['jmd kommt', 'jemand kommt'],
  ['jemandes Meinung', 'jds. Meinung'],
  ['jmds Meinung', 'jemandes Meinung'],
  ['mit (jemandem)', 'mit (jdm.)'],
  ['jemanden/etwas sehen', 'jdn./etw. sehen'],
  ['Etwas, bitte!', 'Etw., bitte!'],
  ['parler à qn', 'parler à quelqu’un'],
  ["parler à quelqu'un", 'parler à qn'],
  ['parler à QQN.', 'parler à quelquʼun'],
  ['demander qch à qn', 'demander quelque chose à quelqu’un'],
  ['chercher quelque chose', 'chercher qch.'],
  ['chercher qqch.', 'chercher quelque chose.'],
  ["l'avis de quelqu'un", 'l’avis de qqn'],
  ['draussen', 'draussen, im Freien'],
  ['im Freien', 'draussen, im Freien'],
  ['draussen', 'draussen/im Freien'],
  ['im Freien', 'draussen/im Freien'],
  ['à l’extérieur', 'dehors,en plein air/à l’extérieur'],
  ['en plein air', 'dehors; en plein air /à l’extérieur'],
  ['draussen', 'draussen/ im Freien'],
  ['im Freien', 'draussen, im Freien/dehors'],
  ['chercher quelque chose', 'chercher qch/trouver qch'],
  ['une employée', 'un employé (m)/une employée (f)'],
  ['le', 'le/la'],
  ['dort', 'Paris (Frankreich, Europa), dort'],
  ['1,5 Liter', '1,5 Liter/eineinhalb Liter'],
  ['eine halbe Stunde', '1/2 Stunde, eine halbe Stunde'],
  ['Kilometer pro Stunde', 'km/h, Kilometer pro Stunde'],
  ['km/h', 'km/h, Kilometer pro Stunde'],
  ['draussen', 'draussen; im Freien'],
  ['IM FREIEN', 'draussen; im Freien'],
  ['draußen', 'draussen; im Freien'],
  ['oeuvre', 'œuvre'],
  ['dehors', 'dehors;en plein air / à l’extérieur'],
  ['à l’extérieur', 'dehors; en plein air / à l’extérieur'],
  ['aider quelqu’un', 'aider qn; soutenir qn'],
  ['sortir', 'quitter (un lieu; une salle); sortir'],
  ['draussen; im Freien', 'draussen; im Freien'],
  ['rennen / laufen', 'rennen / laufen'],
  ['1 / 2', '1 / 2'],
]) assert.equal(matchWrittenAnswer(input, expected), true, input);

for (const [input, expected] of [
  ['sich mit jemanden austauschen', 'sich mit jdm. austauschen'],
  ['Qui est-ce qui...?', 'Qui est-ce que … ?'],
  ['Qui est-ce ?', 'Qui est-ce que … ?'],
  ['Qui est-ce que tu vois ?', 'Qui est-ce que … ?'],
  ['?', 'Qui est-ce que … ?'],
  ['!', '?'],
  ['15', '1.5'],
  ['15', '1 … 5'],
  ['ne bois pas', 'ne … pas'],
  ['jemand fragen', 'jdn. fragen'],
  ['etwas', 'irgendetw.'],
  ['irgendetwas', 'irgendetw.'],
  ['etwasig', 'etwig'],
  ['äjemandem', 'äjdm.'],
  ['jemandem2', 'jdm2'],
  ['etwas.anderes', 'etw.anderes'],
  ['im', 'draussen; im Freien'],
  ['Freien', 'draussen; im Freien'],
  ['draussen; falsch', 'draussen; im Freien'],
  ['qch', 'quelqu’un'],
  ['qn', 'quelque chose'],
  ['parler qn', 'parler à quelqu’un'],
  ['xquelqu’un', 'xqn'],
  ['qch2', 'quelque chose2'],
  ['une clé)', 'chercher (un livre; une clé)'],
  ['1', '1; 2'],
  ['vetir', 'vêtir'],
  ['route', 'une route'],
  ['un route', 'une route'],
  ['les employés (f pl)', 'les employés (m pl)'],
  ['l’entrée', 'l’entrée (f) est payante'],
  ['sport', 'un sportif / une sportive'],
  ['sportif / une sportive', 'un sportif / une sportive'],
  ['im', 'draussen, im Freien'],
  ['Freien', 'draussen/im Freien'],
  ['draussen/falsch', 'draussen/im Freien'],
  ['ca. 1', 'ca. 1,5 Liter'],
  ['2 Stunde', 'ca. 1 / 2 Stunde'],
  ['m', 'm/s'],
  ['s', 'm/s'],
  ['5 kg', '5 kg/m³'],
  ['km', 'km/h, Kilometer pro Stunde'],
  ['clé)', 'chercher (un livre/une clé)'],
  ['1', '1 / 2'],
  ['km', 'km/h'],
  ['   ', ''],
  [null, 'null'],
  ['undefined', undefined],
]) assert.equal(matchWrittenAnswer(input, expected), false, String(input));

// Basically right answers count. Every row is checked as [answer, solution].
const tolerant = {
  en: [
    ['ring', 'ring (sb)'], ['ring sb', 'ring (sb)'], ['ring somebody', 'ring (sb)'], ['ring someone', 'ring (sb.)'],
    ['ring (somebody)', 'ring (sb)'], ['ring (sb)', 'ring sb'], ['to ring sb', 'ring (sb)'], ['call', 'ring (sb) / call (sb)'],
    ['ring s.o.', 'ring (sb)'], ['tell smb smth', 'tell sb sth'],
    ['remind somebody', 'remind (sb/sth)'], ['help sb with it', 'help sb/sth with it'],
    ['color', 'colo(u)r'], ['colour', 'colo(u)r'], ['go', '(to) go'],
    ['to feel', 'feel'], ['dog', 'a dog'], ['the sun', 'sun'],
    ['well known', 'well-known'], ['yes please', 'yes, please'],
    ['I do not know', "I don't know"], ["I can't", 'I cannot'], ["it's late", 'it is late'],
    ['neighbor', 'neighbour'], ['to organize', 'organise'], ['traveling', 'travelling'],
    ['take your time', "take one's time"], ['enjoy yourself', 'enjoy oneself'],
    ...['high low', 'low high', 'high/low', 'high or low', 'high and low', 'high', 'low']
      .flatMap(choice => ['(high / low) blood pressure', 'high/low blood pressure', 'high / low blood pressure']
        .map(solution => [choice + ' blood pressure', solution])),
    ['blood pressure', '(high / low) blood pressure'], ['to sense sth', 'to feel/sense sth'], ['to feel sense', 'to feel / sense'],
    ...['ad advert /advertisement', 'ad advert advertisement', 'advertisement, ad', 'ad/advert', 'ad - advert', 'ad | advert',
      'ad // advert', 'ad /', '/ ad', 'ad or advert', 'ad, advert and advertisement', 'an advert / an ad']
      .map(answer => [answer, 'advert / advertisement / ad']),
    ['dependable, to rely on sb reliable', 'reliable / dependable / to rely on sb'],
    ['monochrome black and white', 'black and white / monochrome'], ['call ring somebody', 'ring (sb) / call (sb)'],
    ['to sense to feel', 'to feel / to sense'],
    ['dont worry', "don't worry"], ['I cant', "I can't"], ['email', 'e-mail'], ['e-mail', 'email'],
    ['salt & pepper', 'salt and pepper'], ['well I never', 'Well! I never'], ['either or', 'either … or'],
  ],
  other: [
    ['ring somebody', 'ring (sb)'], ['something', 'sth'],
    ['Paris', 'Paris (France)'], ['Paris France', 'Paris (France)'],
    ['chercher', 'chercher (un livre; une clé)'], ['chercher une clé', 'chercher (un livre; une clé)'],
    ['anrufen', '(jdn.) anrufen'], ['jemanden anrufen', '(jdn.) anrufen'],
    ['jemanden sehen wollen', 'jdn./etw. sehen wollen'],
    ['im Freien, draussen', 'draussen / im Freien'], ['dehors; draussen', 'draussen, im Freien, dehors'],
    ['est ce que', 'est-ce que'],
    ['hoher tiefer Blutdruck', '(hoher / tiefer) Blutdruck'], ['hoher oder tiefer Blutdruck', 'hoher / tiefer Blutdruck'],
    ['im Freien draussen', 'draussen / im Freien'], ['dehors draussen /im Freien', 'draussen; im Freien; dehors'],
    ['Kilometer pro Stunde km/h', 'km/h, Kilometer pro Stunde'],
    ['une élève', 'un/une élève'], ['rennen laufen', 'rennen / laufen'],
    ['fuer', 'für'], ['Maedchen', 'Mädchen'], ['ne pas', 'ne … pas'], ['Bonjour ça va', 'Bonjour ! Ça va ?'], ['Zauberlehrling', '«Zauberlehrling»'],
  ],
};
const stillWrong = {
  en: [
    ['bring sb', 'ring (sb)'], ['ring sth', 'ring (sb)'], ['sb', 'ring (sb)'], ['(sb)', 'ring (sb)'], ['rang', 'ring (sb)'],
    ['colr', 'colo(u)r'], ['few', 'a few'], ['him', 'to him'], ['a', 'a dog'], ['the', 'the sun'], ['to', 'to go'],
    ['the dog', 'a dog'], ['I do know', "I don't know"], ['prise', 'prize'], ['your house', 'my house'],
    ['for', 'four'], ['ring sb up', 'ring (sb)'],
    ['feel', 'to feel'], ['go', 'to go'], ['feel', 'to feel (sth)'], ['feel', 'to feel / to sense'], ['feel well', 'to feel well'],
    ['high blood', '(high / low) blood pressure'], ['high small blood pressure', '(high / low) blood pressure'], ['pressure', '(high / low) blood pressure'],
    ['its late', "it's late"],
    ...['ad adverb', 'ad advert poster', 'ad ad', 'adadvert', 'advert tisement', 'ad / poster', 'or', '/'].map(answer => [answer, 'advert / advertisement / ad']),
    ['to sense feel', 'to feel / to sense'], ['sense feel', 'to feel / to sense'],
  ],
  other: [
    ['France', 'Paris (France)'], ['Paris Europe', 'Paris (France)'], ['jemandem anrufen', '(jdn.) anrufen'],
    ['Fe3', 'Fe(OH)3'], ['f', 'f(x)'], ['m', 'm (Meter), 1'], ['H', 'H(2)'],
    ['draussen, falsch', 'draussen / im Freien'], ['route', 'une route (f)'], ['le route', 'la route'],
    ['schon', 'schön'], ['draussen Freien', 'draussen / im Freien'], ['mg', 'mg/ml'], ['m s', 'm/s'], ['m s', 'm/s, Meter pro Sekunde'], ['Freien draussen', 'draussen / im Freien'], ['2 1', '1 / 2'],
    ['route la maison', 'une route / la maison'], ['peutêtre', 'peut-être'],
    ['-', 'a-b'], ['(', 'ring (sb)'], ['ring (sb', 'ring (sb)'],
  ],
};
for (const [table, expected] of [[tolerant, true], [stillWrong, false]]) {
  for (const [language, pairs] of Object.entries(table)) {
    for (const [input, solution] of pairs) {
      assert.equal(matchWrittenAnswer(input, solution, language === 'en' ? 'en' : undefined), expected, `«${input}» für «${solution}» (${language})`);
    }
  }
}
assert.equal(matchWrittenAnswer('x', 'x ' + '(a) '.repeat(40)), true, 'Viele Klammern bleiben schnell prüfbar');

function englishExercise(line) {
  const { rows, errors } = parseEnglishVerbImport(line);
  assert.deepEqual(errors, []);
  return verbWritingFields(parseEnglishVerbSide(rows[0].back));
}

const driving = englishExercise(englishVerbExample);
assert.deepEqual(driving.map(field => field.key),
  ['ing', 'infinitive', 'past', 'participle', 'third-person', 'perfect-i', 'perfect-he']);
for (const field of driving) {
  assert.ok(field.matches(field.solution), field.solution);
  for (const blank of [null, '', ' ', '—']) assert.equal(field.matches(blank), false);
}
// Forms marked with a dash are not asked, including the tenses built from them.
assert.deepEqual(englishExercise('können | can | could | – | – | can').map(field => field.key),
  ['infinitive', 'past', 'third-person']);
assert.deepEqual(englishExercise('müssen | must | - | - | - | must').map(field => field.key),
  ['infinitive', 'third-person']);
const [ing, infinitive, past, pastParticiple, third, perfectI, perfectHe] = driving;
assert.ok(!ing.matches('driveing'));
assert.ok(infinitive.matches(' to DRIVE '));
assert.ok(past.matches('I drove.'));
assert.ok(!past.matches('driven'));
assert.ok(!pastParticiple.matches('have driven'));
assert.ok(third.matches('drives'));
assert.ok(third.matches('she drives'));
assert.ok(third.matches('it drives'));
assert.ok(!third.matches('she drive'));
assert.ok(!third.matches('he drive'));
for (const text of ['have driven', 'I have driven', 'I’ve driven']) assert.ok(perfectI.matches(text), text);
for (const text of ['has driven', 'he has driven', "he's driven"]) assert.ok(perfectHe.matches(text), text);
for (const text of ['driven', 'I has driven', 'he have driven', 'have drove', 'has drive']) {
  assert.ok(!perfectI.matches(text) && !perfectHe.matches(text), text);
}
const be = englishExercise('sein | be | was/were | been | being | is');
for (const text of ['was', 'were', 'was/were', 'was / were', 'I was']) assert.ok(be[2].matches(text), text);
assert.ok(!be[2].matches('I were'));
assert.ok(be[4].matches('he is'));
assert.ok(be[6].matches('has been'));
const learn = englishExercise('lernen | learn | learned / learnt | learned / learnt | learning | learns');
assert.ok(learn[2].matches('learnt'));
assert.ok(learn[3].matches('learned'));
assert.ok(learn[5].matches('I have learnt'));
assert.ok(learn[6].matches('has learned'));
assert.ok(!learn[5].matches('learnt'));
assert.ok(!learn[6].matches('have learnt'));
const getUp = englishExercise('aufstehen | get up | got up | got up / gotten up | getting up | gets up');
assert.ok(getUp[0].matches('getting up'));
assert.ok(!getUp[0].matches('getting'));
assert.ok(getUp[6].matches('he has gotten up'));
assert.ok(!getUp[6].matches('has gotten'));

function exercise(line) {
  const { rows, errors } = parseFrenchVerbImport(line);
  assert.deepEqual(errors, []);
  return verbWritingFields(parseFrenchVerbSide(rows[0].back));
}

const courir = exercise(frenchVerbExample);
assert.deepEqual(courir.map(field => field.key), ['present-0', 'present-1', 'present-2', 'present-3', 'present-4', 'present-5', 'stem', 'future-stem', 'auxiliary', 'participle']);
assert.equal(courir[5].label, 'ils / elles');
assert.equal(courir[5].solution, 'ils / elles courent');
for (const answer of ['courent', 'ils courent', 'elles courent', 'ILS/ELLES courent', 'ils / elles courent']) {
  assert.equal(courir[5].matches(answer), true, answer);
}
for (const answer of [null, '', 'ils', 'il court', 'il courent', 'nous courent', 'ils courent vite']) {
  assert.equal(courir[5].matches(answer), false, String(answer));
}
assert.equal(courir[2].matches('on court'), true);
const [stem, futureStem, auxiliary, participle] = courir.slice(6);
assert.deepEqual(courir.slice(6).map(field => field.solution), ['cour-', 'courr', 'avoir', 'couru']);
for (const dash of ['', '-', '‑', '–', '—', '−']) {
  assert.ok(stem.matches(' COUR' + dash + ' '));
  assert.ok(futureStem.matches('courr' + dash));
}
for (const field of courir) {
  for (const blank of [null, '', ' ', '—', '-']) assert.equal(field.matches(blank), false);
}
assert.equal(stem.matches('courr'), false);
assert.equal(futureStem.matches('cour'), false);
assert.equal(futureStem.matches('courrai'), false);
assert.equal(auxiliary.matches('AVOIR'), true);
assert.equal(auxiliary.matches('être'), false);
assert.equal(auxiliary.matches('avoir / être'), false);
assert.equal(participle.label, 'Participe passé');
assert.equal(participle.matches('couru'), true);
assert.equal(participle.matches('avoir couru'), false);

const sortir = exercise('ausgehen | sortir | sort- | être / avoir | sorti | je sors | tu sors | il sort | nous sortons | vous sortez | ils sortent');
for (const answer of ['être', 'avoir', 'avoir/être', 'ÊTRE / avoir']) assert.ok(sortir[8].matches(answer));
for (const answer of ['etre', 'être / faire', 'avoir /']) assert.equal(sortir[8].matches(answer), false);
const manger = exercise('essen | manger | mange- | avoir | mangé | je mange | tu manges | il mange | nous mangeons | vous mangez | ils mangent');
assert.ok(manger[6].matches('mang-'));
assert.ok(!manger[7].matches('mangr'));
const payer = exercise('bezahlen | payer | pay- | avoir | payé | je paie | tu paies | il paie | nous payons | vous payez | ils paient');
assert.ok(payer[7].matches('paier-'));
assert.ok(payer[7].matches('payer'));

const aimer = exercise('lieben | aimer | aim- | avoir | aimé | j’aime | tu aimes | il aime | nous aimons | vous aimez | ils aiment');
assert.equal(aimer[0].solution, 'j’aime');
assert.equal(aimer[0].matches(" J'AIME "), true);
assert.equal(aimer[0].matches('je aime'), false);
assert.equal(aimer[0].matches('j’ aime'), false);
assert.equal(aimer[9].matches('aime'), false);
assert.equal(aimer[9].matches('aime\u0301'), true);

const reflexive = exercise('sich anziehen | s’habiller | habill- | être | habillé | je m’habille | tu t’habilles | elle s’habille | nous nous habillons | vous vous habillez | elles s’habillent');
assert.equal(reflexive[0].matches("m'habille"), true);
assert.equal(reflexive[0].matches("je m'habille"), true);
assert.equal(reflexive[0].matches('habille'), false);
assert.equal(reflexive[3].matches('nous habillons'), true);
assert.equal(reflexive[3].matches('nous nous habillons'), true);
assert.equal(reflexive[3].matches('habillons'), false);

const weather = exercise('regnen | pleuvoir | pleuv- | avoir | — | — | — | il pleut | — | — | —');
assert.deepEqual(weather.map(field => field.key), ['present-2', 'stem', 'future-stem', 'auxiliary']);
assert.equal(weather[0].label, 'il');
assert.equal(weather[0].matches('il pleut'), true);
assert.equal(weather[0].matches('elle pleut'), false);
assert.deepEqual(verbWritingFields(null), []);
const incomplete = exercise('sich wieder setzen | se rasseoir | — | — | — | — | — | — | il se rassied | — | — | —');
assert.deepEqual(incomplete.map(field => field.key), ['present-2']);

console.log('Written answers checked for vocabulary, English verb forms and variants, French conjugations, stems, auxiliaries, participles, reflexives, elisions and incomplete tables.');
