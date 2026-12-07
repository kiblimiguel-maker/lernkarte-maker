function normalizeAnswer(text) {
  return text.normalize('NFC').toLowerCase()
    .replace(/[‘’ʼ]/gu, "'")
    .replace(/[‐‑]/gu, '-')
    .replace(/\s+([,.;:!?])/gu, '$1')
    .replace(/\s+/gu, ' ')
    .trim();
}

// The import guide uses these annotations for display and a spaced slash for alternatives.
const genderAnnotation = /\(\s*[mf](?:\s+pl)?\s*\)/gu;

const germanPlaceholders = {
  jd: 'jemand', jmd: 'jemand',
  jdm: 'jemandem', jmdm: 'jemandem',
  jdn: 'jemanden', jmdn: 'jemanden',
  jds: 'jemandes', jmds: 'jemandes',
  etw: 'etwas'
};

// Expand standalone dictionary abbreviations, including before commas or slashes.
const placeholder = /(?<![\p{L}\p{M}\p{N}_])(jm?d[mns]?|etw)\.?(?![.\p{L}\p{M}\p{N}_])/gu;

function normalizeVocabulary(text) {
  return normalizeAnswer(text).replace(placeholder, (_, abbreviation) => germanPlaceholders[abbreviation]);
}

function matchAnswer(input, expectedString, normalize = normalizeAnswer) {
  if (typeof input !== 'string' || typeof expectedString !== 'string') return false;
  const answer = normalize(input);
  const expected = normalize(expectedString);
  if (!answer || !expected) return false;

  const matches = term => answer === term || answer === normalizeAnswer(term.replace(genderAnnotation, ' '));
  if (matches(expected)) return true;

  const alternatives = expected.split(' / ');
  return alternatives.length > 1 && alternatives.every(term => /\p{L}/u.test(term))
    && alternatives.some(matches);
}

export function matchWrittenAnswer(input, expectedString) {
  return matchAnswer(input, expectedString, normalizeVocabulary);
}

// Only the subjects present in the saved row are valid (e.g. only «il» for «il faut»).
export function verbWritingFields(verb) {
  const fields = [];
  for (const [index, { pronoun, separator, form }] of (verb?.forms ?? []).entries()) {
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
  if (verb?.participle) {
    const participle = verb.participle;
    fields.push({
      key: 'participle',
      label: 'Participe passé',
      solution: participle,
      matches: answer => matchAnswer(answer, participle)
    });
  }
  return fields;
}
