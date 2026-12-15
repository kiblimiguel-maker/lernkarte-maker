(() => {
  'use strict';

  const wordCharacter = /[\p{L}\p{N}_]/u;

  function codePointBefore(text, index) {
    if (index <= 0) return '';
    let start = index - 1;
    const unit = text.charCodeAt(start);
    if (unit >= 0xdc00 && unit <= 0xdfff && start > 0) start -= 1;
    return text.slice(start, index);
  }

  function codePointAfter(text, index) {
    return index < text.length ? String.fromCodePoint(text.codePointAt(index)) : '';
  }

  // Return text segments for display only. The source card value is never changed.
  function genderSegments(value) {
    const text = String(value ?? '');
    const segments = [];
    const marker = /\(\s*([mf])(?:\s+pl)?\s*\)|une|un|le|la/giu;
    let cursor = 0;
    let match;

    while ((match = marker.exec(text))) {
      const isMarker = match[1] !== undefined;
      const before = codePointBefore(text, match.index);
      const after = codePointAfter(text, marker.lastIndex);
      if (!isMarker && (wordCharacter.test(before) || wordCharacter.test(after))) continue;

      if (match.index > cursor) segments.push({ text: text.slice(cursor, match.index), gender: null });
      const token = match[0];
      const article = token.toLowerCase();
      const gender = isMarker ? match[1].toLowerCase() : article === 'un' || article === 'le' ? 'm' : 'f';
      segments.push({ text: token, gender });
      cursor = marker.lastIndex;
    }

    if (cursor < text.length || !segments.length) segments.push({ text: text.slice(cursor), gender: null });
    return segments;
  }

  function colourInk(value) {
    const hex = /^#[0-9a-f]{6}$/i.test(value) ? value : '#3378F6';
    const rgb = [1, 3, 5].map(offset => parseInt(hex.slice(offset, offset + 2), 16) / 255);
    const linear = rgb.map(channel => channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4);
    const luminance = linear[0] * .2126 + linear[1] * .7152 + linear[2] * .0722;
    return (luminance + .05) / .05 >= 1.05 / (luminance + .05) ? '#000000' : '#FFFFFF';
  }

  const subjectPalette = [
    ['#C7433D', 'Rot'], ['#83B8D9', 'Hellblau'], ['#39834B', 'Grün'], ['#91BB63', 'Hellgrün'],
    ['#275C3A', 'Dunkelgrün'], ['#366FA8', 'Blau'], ['#29466F', 'Dunkelblau'], ['#888B8D', 'Grau'],
    ['#292929', 'Schwarz'], ['#FFFFFF', 'Weiss'], ['#E8C44B', 'Gelb'], ['#D9873E', 'Orange'],
    ['#CF6D96', 'Pink'], ['#8665A8', 'Violett'], ['#459E9D', 'Türkis'], ['#D8BD97', 'Beige']
  ];

  function subjectSurface(hex) {
    const rgb = [1, 3, 5].map(offset => parseInt(hex.slice(offset, offset + 2), 16));
    const low = Math.min(...rgb), high = Math.max(...rgb);
    const spread = high - low;
    const comfortableSpread = 80;
    const selected = hex.toUpperCase();
    if (spread <= comfortableSpread || subjectPalette.some(([colour]) => colour === selected)) return hex;

    // Soften only vivid colours. Scaling every channel by the same amount
    // preserves the hue, while a lower midpoint takes the glare off the tile.
    const intensity = (spread - comfortableSpread) / (255 - comfortableSpread);
    const scale = (comfortableSpread - intensity * 12) / spread;
    const midpoint = (low + high) / 2;
    return '#' + rgb.map(channel => Math.round(midpoint - intensity * 36 + (channel - midpoint) * scale)
      .toString(16).padStart(2, '0')).join('');
  }

  const safeColor = (value, fallback = '#7895C8') =>
    typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;

  // Keep the same palette fallback and contrast everywhere a subject appears.
  function subjectCardStyle(value, index = 0) {
    const surface = subjectSurface(safeColor(value, subjectPalette[index % subjectPalette.length][0]));
    return `--subject-surface:${surface};--subject-ink:${colourInk(surface)}`;
  }

  const api = { genderSegments, colourInk, subjectPalette, subjectSurface, subjectCardStyle, safeColor };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof globalThis !== 'undefined') globalThis.WortwerkPresentation = api;
})();
