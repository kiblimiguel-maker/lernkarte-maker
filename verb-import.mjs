export const importLineSeparator = /\r\n?|\n|\u2028|\u2029/u;
export const verbImportFields = line => line.replace(/(?<!\\)\\\s*$/u, '').split('|').map(field => field.trim());
export const isGap = value => /^[-‐‑‒–—―−]*$/u.test(value.replace(/[\s\p{Cf}]/gu, ''));

export function verbImportLines(text) {
  const lines = String(text ?? '').replace(/^\uFEFF/u, '').split(importLineSeparator);
  const start = lines.findIndex(line => line.trim());
  const end = lines.findLastIndex(line => line.trim());
  const fence = lines[start]?.trim().match(/^([\x60~])\1{2,}(?=\s|[\w-]|$)/u)?.[0];
  if (fence && end > start && lines[end].trim() === fence) {
    lines[start] = '';
    lines[end] = '';
  }
  return lines;
}
