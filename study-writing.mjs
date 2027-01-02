import { comparableImparfaitStem, stemForComparison } from './french-verbs.mjs';
import { expandEnglishPlaceholders } from './english-vocabulary.mjs';
import { listsTranslations, loosen, optionalVariants, placeholderChoices, sameMeaning, withoutConjunctions, wordChoices } from './answer-tolerance.mjs';

function normalizeAnswer(text) {
  return text.normalize('NFC').toLowerCase()
    .replace(/[‘’ʼ]/gu, "'")
    .replace(/[‐‑]/gu, '-')
    .replace(/\s+/gu, ' ')
    .replace(/ ([,.;:!?])/gu, '$1')
    .trim();
}

// The import guide uses these gender annotations for display.
const genderAnnotation = /\(\s*[mf](?:\s+pl)?\s*\)/gu;

const vocabularyPlaceholders = {
  jd: 'jemand', jmd: 'jemand',
  jdm: 'jemandem', jmdm: 'jemandem',
  jdn: 'jemanden', jmdn: 'jemanden',
  jds: 'jemandes', jmds: 'jemandes',
  etw: 'etwas',
  qn: "quelqu'un", qqn: "quelqu'un",
  qch: 'quelque chose', qqch: 'quelque chose'
};

// Expand standalone dictionary abbreviations, including before commas or slashes.
const placeholder = /(?<![\p{L}\p{M}\p{N}_])(jm?d[mns]?|etw|qq?n|qq?ch)\.?(?![.\p{L}\p{M}\p{N}_])/gu;

function normalizeVocabulary(text) {
  return normalizeAnswer(text)
    .replace(/ *(?:…|\.{2,}) */gu, ' … ')
    .replace(placeholder, (_, abbreviation) => vocabularyPlaceholders[abbreviation])
    .replace(/ß/gu, 'ss')
    .replace(/œ/gu, 'oe')
    // Sentence endings are optional after words. Keep punctuation-only answers and numbers distinct.
    .replace(/(?<=[\p{L}\p{M})])[ .!?…]+$/u, '')
    .trim();
}

// Consume numbers and common unit ratios whole before looking for list separators.
const number = /\d+(?:(?:,| *\/ *)\d+)*/u;
const unit = /(?:min|mol|h|[khdcmµμn]?[mgls])[²³]?/u;
const unitRatio = String.raw`(?<![\p{L}\p{M}_])${unit.source}(?: *\/ *${unit.source})+(?![\p{L}\p{M}\p{N}_])`;
const vocabularyTokens = new RegExp(`${number.source}|${unitRatio}|(?<punctuation>[(),;/])`, 'gu');

function vocabularyAlternatives(text) {
  const terms = [];
  let start = 0;
  let depth = 0;
  for (const { groups: { punctuation }, index } of text.matchAll(vocabularyTokens)) {
    if (!punctuation) continue;
    if (punctuation === '(') depth++;
    else if (punctuation === ')') {
      if (!depth) return [text];
      depth--;
    } else if (!depth) {
      terms.push(text.slice(start, index).trim());
      start = index + 1;
    }
  }
  if (depth) return [text];
  terms.push(text.slice(start).trim());
  return terms;
}

function matchAnswer(input, expectedString, normalize = normalizeAnswer, splitAlternatives = text => text.split(' / ')) {
  if (typeof input !== 'string' || typeof expectedString !== 'string') return false;
  const answer = normalize(input);
  if (!answer) return false;

  const matches = term => {
    const normalized = normalize(term);
    return answer === normalized || answer === normalize(normalized.replace(genderAnnotation, ' '));
  };
  if (matches(expectedString)) return true;

  const alternatives = splitAlternatives(normalizeAnswer(expectedString));
  return alternatives.length > 1 && alternatives.every(term => /\p{L}/u.test(term))
    && alternatives.some(matches);
}

function normalizeEnglish(text) {
  return expandEnglishPlaceholders(normalizeAnswer(text))
    .replace(/\bsomeone\b/gu, 'somebody')
    .replace(/(?<=[\p{L}\p{M})])[ .!?…]+$/u, '');
}

// These placeholders only occur in English, also in decks without a language setting.
const englishPlaceholder = /(?<![\p{L}\p{M}\p{N}_])(?:sb|sth|somebody|someone|something)(?![\p{L}\p{M}\p{N}_])/iu;

function answerTerms(text) {
  const terms = vocabularyAlternatives(text);
  return terms.length > 1 && terms.every(term => /\p{L}/u.test(term)) ? terms : [text];
}

export function matchWrittenAnswer(input, expectedString, language) {
  if (typeof input !== 'string' || typeof expectedString !== 'string') return false;
  const english = language === 'en' || englishPlaceholder.test(expectedString);
  const normalize = english ? normalizeEnglish : normalizeVocabulary;
  if (matchAnswer(input, expectedString, normalize, vocabularyAlternatives)) return true;

  const answer = normalize(input);
  if (!/\p{L}/u.test(answer)) return false;
  const comparable = text => loosen(normalize(text), english);
  const solution = normalize(expectedString);
  const solutions = [...new Set([solution, ...placeholderChoices(solution)]
    .flatMap(text => wordChoices(text, vocabularyAlternatives))
    .flatMap(text => [text, ...answerTerms(text)]))];
  // «e-mail» and «email» are the same word in English.
  const joined = text => english ? text.replace(/(?<=\p{L})-(?=\p{L})/gu, '') : text;
  const variantsOf = term => optionalVariants(term, vocabularyAlternatives)
    .flatMap(text => [comparable(text), comparable(joined(text))]).filter(Boolean);
  const accepted = [...new Set(solutions.flatMap(variantsOf))];
  const matches = text => {
    const plain = /^[^()]*(?:\([^()]*\)[^()]*)+$/u.test(text) ? text.replace(/[()]/gu, '') : text;
    const versions = [text, plain, joined(plain)];
    if (/[/;]/u.test(solution)) versions.push(withoutConjunctions(plain));
    return versions.some(version => accepted.some(term => sameMeaning(comparable(version), term, english)));
  };
  if (matches(answer)) return true;
  // Several saved translations may be given in any order.
  const given = answerTerms(answer);
  if (given.length > 1 && solutions.length > 1 && given.every(matches)) return true;
  const translations = answerTerms(solution);
  if (translations.length < 2) return false;
  const list = vocabularyAlternatives(answer.replace(/ +[-–—+•] +|[|\\]/gu, ' / ')).map(comparable).filter(Boolean).join(' ');
  return [list, withoutConjunctions(list)].some(text => listsTranslations(text, translations.map(variantsOf), english));
}

function englishVerbWritingFields(verb) {
  const normalize = text => normalizeEnglish(text).replace(/ *\/ */gu, '/');
  const matches = (text, form) => matchAnswer(text, form, normalize, vocabularyAlternatives);
  function field(key, label, solution, check = text => matches(text, solution)) {
    return {
      key, label, solution,
      matches(answer) {
        return typeof answer === 'string' && check(normalizeAnswer(answer));
      }
    };
  }
  // Check the auxiliary before accepting any one of the saved participle variants.
  // A missing form also removes the examples built from it.
  return [
    verb.ing && field('ing', '-ing Form', verb.ing),
    field('infinitive', 'Infinitive', verb.infinitive, text => matches(text.replace(/^to /u, ''), verb.infinitive)),
    verb.past && field('past', 'Simple Past', verb.past, text =>
      text.startsWith('i ') ? matches(text.slice(2), verb.pastI) : matches(text, verb.past)),
    verb.participle && field('participle', 'Past Participle', verb.participle),
    verb.thirdPerson && field('third-person', 'Present Simple · he/she/it', 'he ' + verb.thirdPerson, text =>
      matches(text.replace(/^(?:he|she|it) /u, ''), verb.thirdPerson)),
    verb.participle && field('perfect-i', 'Present Perfect · I', 'I have ' + verb.participle, text =>
      matches(/^(?:i have|i've|have) (.+)$/u.exec(text)?.[1], verb.participle)),
    verb.participle && field('perfect-he', 'Present Perfect · he', 'he has ' + verb.participle, text =>
      matches(/^(?:he has|he's|has) (.+)$/u.exec(text)?.[1], verb.participle))
  ].filter(Boolean);
}

// Only the subjects present in the saved row are valid (e.g. only «il» for «il faut»).
export function verbWritingFields(verb) {
  if (!verb) return [];
  if (verb.language === 'en') return englishVerbWritingFields(verb);
  const fields = [];
  for (const [index, { pronoun, separator, form }] of (verb.forms ?? []).entries()) {
    if (!form) continue;
    const subject = normalizeAnswer(pronoun).replace(/\s*\/\s*/gu, '/');
    const subjects = subject.includes('/') ? [subject, ...subject.split('/')] : [subject];
    const prefixes = subjects.map(value => value + separator);
    fields.push({
      key: 'present-' + index,
      label: pronoun,
      solution: pronoun + separator + form,
      matches(answer) {
        if (matchAnswer(answer, form)) return true;
        if (typeof answer !== 'string') return false;
        const text = normalizeAnswer(answer).replace(/\s*\/\s*/gu, '/');
        return prefixes.some(prefix => {
          if (!text.startsWith(prefix)) return false;
          const remainder = text.slice(prefix.length);
          return !remainder.startsWith(' ') && matchAnswer(remainder, form);
        });
      }
    });
  }

  const lemma = normalizeAnswer(verb.infinitive ?? '');
  function addField(key, label, solution, normalize = normalizeAnswer) {
    if (!solution) return;
    fields.push({ key, label, solution, matches: answer => matchAnswer(answer, solution, normalize) });
  }
  addField('stem', 'Imparfait-Stamm', verb.stem, text => comparableImparfaitStem(lemma, text.trim()));
  addField('future-stem', 'Futur-simple-Stamm', verb.futureStem, text => {
    const stem = stemForComparison(text.trim());
    return lemma.endsWith('ayer') ? stem.replace(/ayer$/u, 'aier') : stem;
  });
  addField('auxiliary', 'Hilfsverb', verb.auxiliary, text =>
    normalizeAnswer(text).replace(/ *\/ */gu, '/').replace(/^être\/avoir$/u, 'avoir/être'));
  addField('participle', 'Participe passé', verb.participle);
  return fields;
}
