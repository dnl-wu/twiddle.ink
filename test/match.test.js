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
