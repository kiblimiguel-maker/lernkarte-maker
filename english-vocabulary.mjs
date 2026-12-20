// Expand dictionary placeholders only within English text, never in the saved term.
export function expandEnglishPlaceholders(text) {
  return text.replace(/(?<![\p{L}\p{M}\p{N}_])(sb|sth)\.?(?![\p{L}\p{M}\p{N}_])/gu,
    (_, word) => word === 'sb' ? 'somebody' : 'something');
}
