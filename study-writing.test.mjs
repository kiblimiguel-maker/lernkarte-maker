import assert from 'node:assert/strict';
import { matchWrittenAnswer } from './study-writing.mjs';

for (const [input, expected] of [
  ['  UNE\u00a0 route ', 'une route'],
  ['ve\u0302tir', 'vêtir'],
  ["À l'aéroport", 'à l’aéroport (m)'],
  ['l’entrée est payante', 'l’entrée (f) est payante'],
  ["L'école, où est-elle ?", 'L’école (f), où est‑elle\u202f?'],
  ['les employés (m pl)', 'les employés (m pl)'],
  ['une sportive', 'un sportif / une sportive'],
  ['eine Sportlerin', 'ein Sportler / eine Sportlerin'],
  ['un employé', 'un employé (m) / une employée (f)'],
  ['rennen / laufen', 'rennen / laufen'],
  ['1 / 2', '1 / 2'],
]) assert.equal(matchWrittenAnswer(input, expected), true, input);

for (const [input, expected] of [
  ['vetir', 'vêtir'],
  ['route', 'une route'],
  ['un route', 'une route'],
  ['les employés (f pl)', 'les employés (m pl)'],
  ['l’entrée', 'l’entrée (f) est payante'],
  ['sport', 'un sportif / une sportive'],
  ['sportif / une sportive', 'un sportif / une sportive'],
  ['le', 'le/la'],
  ['1', '1 / 2'],
  ['km', 'km/h'],
  ['Paris', 'Paris, France'],
  ['Paris', 'Paris (France)'],
  ['   ', ''],
  [null, 'null'],
  ['undefined', undefined],
]) assert.equal(matchWrittenAnswer(input, expected), false, String(input));

console.log('Written answers checked for typography, accents, articles, annotations and alternatives.');
