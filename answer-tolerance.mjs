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

const contractions = [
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
    .replace(/(?<=[\p{L}\p{M}]), ?(?=\p{L})/gu, ' ');
  if (!english) return result;
  result = result
    .replace(/(?<!\p{L})(?:s\.o\.?|smb\.?)(?![\p{L}\p{N}])/gu, 'somebody')
    .replace(/(?<!\p{L})smth\.?(?![\p{L}\p{N}])/gu, 'something');
  for (const [pattern, replacement] of [...contractions, ...spellings]) result = result.replace(pattern, replacement);
  return result;
}

// «few» and «a few» or «him» and «to him» have different meanings.
const optionalLead = /^(?:to (?!(?:the|an?|my|your|his|her|its|our|their|me|you|him|it|us|them|somebody|something)\b)|(?:an?|the) (?!(?:few|little)\b))(?=\p{L})/u;

function withPronounPlaceholders(text) {
  return text.replace(/\b(?:my|your|him|her|it|our|them)sel(?:f|ves)\b/gu, 'oneself')
    .replace(/\b(?:my|your|his|her|its|our|their)\b/gu, "one's");
}

export function sameMeaning(answer, solution, english) {
  if (answer === solution) return true;
  if (!english) return false;
  if (/\bone(?:'s|self)\b/u.test(solution)) answer = withPronounPlaceholders(answer);
  return answer === solution
    || answer === solution.replace(optionalLead, '')
    || answer.replace(optionalLead, '') === solution;
}
