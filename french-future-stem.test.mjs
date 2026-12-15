import assert from 'node:assert/strict';
import { inferFutureStem } from './french-future-stem.mjs';

for (const [infinitive, expected] of [
  ['parler', 'parler'], ['finir', 'finir'], ['prendre', 'prendr'], ['haïr', 'haïr'],
  ['être', 'ser'], ['AVOIR', 'aur'], ['savoir', 'saur'], ['faire', 'fer'], ['refaire', 'refer'],
  ['aller', 'ir'], ['installer', 'installer'], ['vouloir', 'voudr'], ['pouvoir', 'pourr'],
  ['devoir', 'devr'], ['valoir', 'vaudr'], ['recevoir', 'recevr'], ['émouvoir', 'émouvr'],
  ['voir', 'verr'], ['revoir', 'reverr'], ['prévoir', 'prévoir'], ['pourvoir', 'pourvoir'],
  ['venir', 'viendr'], ['tenir', 'tiendr'], ['obtenir', 'obtiendr'], ['courir', 'courr'],
  ['parcourir', 'parcourr'], ['mourir', 'mourr'], ['acquérir', 'acquerr'], ['guérir', 'guérir'],
  ['accueillir', 'accueiller'], ['falloir', 'faudr'], ['pleuvoir', 'pleuvr'],
  ['envoyer', 'enverr'], ['renvoyer', 'renverr'], ['payer', 'paier'], ['nettoyer', 'nettoier'],
  ['appuyer', 'appuier'], ['acheter', 'achèter'], ['rejeter', 'rejetter'], ['appeler', 'appeller'],
  ['se souvenir', 'souviendr'], [' Se  lever ', 'lèver'], ['s’habiller', 'habiller'],
  ["s'en aller", 'ir'], ['s’asseoir', 'assoir'], ['s’inquiéter', 'inquiéter'],
  ['e\u0301crire', 'écrir'], ['s’y mettre', 'mettr'],
]) assert.equal(inferFutureStem(infinitive), expected, infinitive);

for (const unknown of [null, 12, '', '—', 'er', 'il faut', 'dire / parler', 'faire qqch', 'voir|aller', '<finir>']) {
  assert.equal(inferFutureStem(unknown), '', String(unknown));
}

console.log('French futur simple stem checks passed.');
