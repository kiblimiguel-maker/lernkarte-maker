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

export function matchWrittenAnswer(input, expectedString) {
  if (typeof input !== 'string' || typeof expectedString !== 'string') return false;
  const answer = normalizeAnswer(input);
  const expected = normalizeAnswer(expectedString);
  if (!answer || !expected) return false;

  const matches = term => answer === term || answer === normalizeAnswer(term.replace(genderAnnotation, ' '));
  if (matches(expected)) return true;

  const alternatives = expected.split(' / ');
  return alternatives.length > 1 && alternatives.every(term => /\p{L}/u.test(term))
    && alternatives.some(matches);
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
        if (matchWrittenAnswer(answer, form)) return true;
        if (typeof answer !== 'string') return false;
        const text = normalizeAnswer(answer).replace(/\s*\/\s*/gu, '/');
        return prefixes.some(prefix => {
          if (!text.startsWith(prefix)) return false;
          const remainder = text.slice(prefix.length);
          return !remainder.startsWith(' ') && matchWrittenAnswer(remainder, form);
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
      matches: answer => matchWrittenAnswer(answer, participle)
    });
  }
  return fields;
}
