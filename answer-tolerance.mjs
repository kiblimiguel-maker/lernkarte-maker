// Compares answers that are basically right although they are not written exactly like the card.
// Typos, wrong word forms, accents and French or German articles still count as mistakes.

const maxOptionalParts = 5;
const parenthesis = /\(([^()]*)\)/u;

// «ring (sb)» accepts the text with and without the part in brackets, «colo(u)r» works the same way.
// Formulas such as «Fe(OH)3» or «f(x)» keep their brackets.
export function optionalVariants(term, splitAlternatives) {
  if (/[\d=+*^<>]|(?<![\p{L}\p{M}])\p{L}\(/u.test(term)) return [term];
  const parts = term.match(/\(/gu)?.length ?? 0;
  if (parts > maxOptionalParts) return [term, term.replace(/\([^()]*\)/gu, ''), term.replace(/[()]/gu, '')];
  let variants = [term];
  for (let i = 0; i < parts; i++) {
    variants = [...new Set(variants.flatMap(text => {
      const match = parenthesis.exec(text);
      if (!match) return [text];
      const before = text.slice(0, match.index);
      const after = text.slice(match.index + match[0].length);
      return ['', match[1], ...splitAlternatives(match[1])].map(part => before + part + after);
    }))];
  }
  return variants;
}

const placeholderPair = /(?<![\p{L}\p{M}])(somebody|jemand(?:e[mns])?|quelqu'un) *\/ *(something|etwas|quelque chose)(?![\p{L}\p{M}])/gu;

// «help sb/sth with it» offers a choice within the phrase and not two separate translations.
export function placeholderChoices(text) {
  return [text.replace(placeholderPair, '$1'), text.replace(placeholderPair, '$2')].filter(choice => choice !== text);
}

const choiceWord = String.raw`[\p{L}\p{M}][\p{L}\p{M}'-]+`;
const wordChoice = new RegExp(String.raw`(?<![\p{L}\p{M}\p{N}'-])${choiceWord}(?: *\/ *${choiceWord})+(?![\p{L}\p{M}\p{N}'-])`, 'gu');
const functionWord = /^(?:to|an?|the|ein(?:e[mnrs]?)?|der|die|das|de[mns]|i[mn]|am|zu[mr]?|une?|les?|la|des?|du|en|au|à)$/u;
const maxWordChoices = 3;

// «high/low blood pressure» accepts either word or both in any order.
// «draussen / im Freien» stays two separate translations because «im» starts a new phrase.
export function wordChoices(text, splitAlternatives) {
  const choices = (text.match(wordChoice) ?? []).slice(0, maxWordChoices);
  let variants = [text];
  for (const choice of choices) {
    const words = splitAlternatives(choice);
    const functionWords = words.filter(word => functionWord.test(word)).length;
    if (words.length < 2 || (functionWords && functionWords < words.length)) continue;
    const replacements = [choice, ...words, [...words].reverse().join(' ')];
    variants = variants.flatMap(variant => replacements.map(part => variant.replace(choice, () => part)));
  }
  return variants;
}

// «high or low» answers a card that lists «high / low».
export function withoutConjunctions(text) {
  return text.replace(/(?<=[\p{L}\p{M}]) (?:or|and|oder|und|ou|et) (?=\p{L})/gu, ' ');
}

const contractions = [
  [/\b(do|does|did|is|are|was|were|have|has|had|would|could|should|ca|wo)nt\b/gu, "$1n't"],
  [/\bcan(?:'t|not)\b/gu, 'can not'],
  [/\bwon't\b/gu, 'will not'],
  [/\bshan't\b/gu, 'shall not'],
  [/n't\b/gu, ' not'],
  [/\bi'm\b/gu, 'i am'],
  [/\blet's\b/gu, 'let us'],
  [/'re\b/gu, ' are'],
  [/'ve\b/gu, ' have'],
  [/'ll\b/gu, ' will'],
  [/\b(he|she|it)'s (?=(?:got|been)\b)/gu, '$1 has '],
  [/\b(he|she|it|that|there|here|what|who|where|how)'s\b/gu, '$1 is'],
];

// British and American spellings of the same word.
const spellings = [
  [/\b((?:dis)?colo|(?:un)?favo|neighbo|(?:mis)?behavio|(?:dis)?hono|humo|labo|harbo|flavo|rumo|armo|vapo|savio|endeavo)ur/gu, '$1r'],
  [/\b((?:kilo|centi|milli)?met|(?:kilo|centi|milli)?lit|cent|theat|fib)re(s?)\b/gu, '$1er$2'],
  [/(?<=\b\p{L}{3,})is(?=(?:e[ds]?|ing|ations?)\b)/gu, 'iz'],
  [/\b(travel|cancel|label|model|signal|level)l(?=(?:ed|ing|ers?)\b)/gu, '$1'],
  [/\bgrey/gu, 'gray'],
];

export function loosen(text, english) {
  let result = text
    .replace(/(?<=[\p{L}\p{M}])-(?=\p{L})/gu, ' ')
    .replace(/["„“”«»]/gu, '')
    .replace(/(?<=[\p{L}\p{M}]) *(?:…|\.{2,}) *(?=\p{L})/gu, ' ')
    .replace(/(?<=[\p{L}\p{M}])(?:, ?|[.!?:;] )(?=\p{L})/gu, ' ')
    // Units such as «m/s» keep their slash.
    .replace(/(?<=[\p{L}\p{M}]{2}) *[/;] *(?=[\p{L}\p{M}]{2})/gu, ' ')
    .trim();
  if (!english) return result.replace(/[äöü]/gu, umlaut => ({ ä: 'ae', ö: 'oe', ü: 'ue' })[umlaut]);
  result = result
    .replace(/ & /gu, ' and ')
    .replace(/(?<!\p{L})(?:s\.o\.?|smb\.?)(?![\p{L}\p{N}])/gu, 'somebody')
    .replace(/(?<!\p{L})smth\.?(?![\p{L}\p{N}])/gu, 'something');
  for (const [pattern, replacement] of [...contractions, ...spellings]) result = result.replace(pattern, replacement);
  return result;
}

// «few» and «a few» or «him» and «to him» have different meanings.
const optionalArticle = /^(?:an?|the) (?!(?:few|little)\b)(?=\p{L})/u;
const optionalTo = /^to (?!(?:the|an?|my|your|his|her|its|our|their|me|you|him|it|us|them|somebody|something)\b)(?=\p{L})/u;

function withPronounPlaceholders(text) {
  return text.replace(/\b(?:my|your|him|her|it|our|them)sel(?:f|ves)\b/gu, 'oneself')
    .replace(/\b(?:my|your|his|her|its|our|their)\b/gu, "one's");
}

export function sameMeaning(answer, solution, english) {
  if (answer === solution) return true;
  if (!english) return false;
  if (/\bone(?:'s|self)\b/u.test(solution)) answer = withPronounPlaceholders(answer);
  return answer === solution
    || answer === solution.replace(optionalArticle, '')
    || answer.replace(optionalArticle, '') === solution
    // An extra «to» is fine, but a «to» on the card has to be written.
    || answer.replace(optionalTo, '') === solution;
}

// «ad advert /advertisement» lists saved translations in any order, whatever separates them.
// Every word has to belong to a translation, and each translation counts once.
export function listsTranslations(answer, translations, english) {
  const words = answer.split(' ').filter(Boolean);
  const longest = Math.max(...translations.flat().map(text => text.split(' ').length)) + 1;
  const visited = new Set();
  function restMatches(start, used) {
    if (start === words.length) return used.length > 0;
    const state = start + ':' + [...used].sort().join();
    if (visited.has(state)) return false;
    visited.add(state);
    for (let end = start + 1; end <= Math.min(words.length, start + longest); end++) {
      const part = words.slice(start, end).join(' ');
      for (const [index, variants] of translations.entries()) {
        if (!used.includes(index) && variants.some(text => sameMeaning(part, text, english))
          && restMatches(end, [...used, index])) return true;
      }
    }
    return false;
  }
  return restMatches(0, []);
}
