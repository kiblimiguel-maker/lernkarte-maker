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
