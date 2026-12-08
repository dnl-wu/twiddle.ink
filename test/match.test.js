import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matches } from '../match.js';

const shark = { w: 'shark', alt: [] };
const phone = { w: 'phone', alt: ['cellphone', 'mobile'] };
const ice = { w: 'ice cream', alt: ['cone'] };

test('accepts the word, case, articles, plurals, one typo', () => {
  for (const g of ['shark', 'SHARK', 'a shark', 'sharks', 'My guess is shark', 'shrak', 'Shark!']) assert.ok(matches(g, shark), g);
});

test('rejects other words', () => {
  for (const g of ['boat', 'fin', 'sha', '', 'sharkboat', 'whale']) assert.ok(!matches(g, shark), g);
});

test('aliases and multi-word answers', () => {
  assert.ok(matches('mobile', phone));
  assert.ok(matches('icecream', ice));
  assert.ok(matches('an ice cream', ice));
  assert.ok(matches('cone', ice));
});

test('short words need an exact read', () => {
  assert.ok(!matches('bat', { w: 'cat', alt: [] }));
  assert.ok(matches('cats', { w: 'cat', alt: [] }));
});

test('the deck: vague words, the article split off, guesses still match', async () => {
  const { WORDS } = await import('../words.js');
  assert.ok(WORDS.length >= 24, 'enough for eight sets of three');
  assert.equal(new Set(WORDS.map((x) => x.w)).size, WORDS.length, 'no duplicates');
  for (const x of WORDS) assert.ok(['', 'a', 'an', 'the'].includes(x.art), x.w);
  const lie = WORDS.find((x) => x.w === 'lie');
  assert.equal(lie.art, 'a');
  assert.ok(matches('a lie', lie) && matches('lies', lie) && matches('lying', lie));
  const love = WORDS.find((x) => x.w === 'love');
  assert.equal(love.art, '');
  assert.ok(matches('LOVE', love) && !matches('hate', love));
  for (const x of WORDS) if (x.art === 'an') assert.match(x.w, /^[aeiou]/, x.w);
});
