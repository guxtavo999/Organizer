import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitSize, putPhoto, getPhoto, deletePhoto } from '../js/photos.js';

test('fitSize reduz mantendo a proporção', () => {
  assert.deepEqual(fitSize(4032, 3024), { w: 800, h: 600 });
  assert.deepEqual(fitSize(3024, 4032), { w: 600, h: 800 });
});

test('fitSize não amplia', () => {
  assert.deepEqual(fitSize(500, 300), { w: 500, h: 300 });
});

test('fitSize nunca devolve lado zero', () => {
  const r = fitSize(1, 5000);
  assert.ok(r.w >= 1 && r.h === 800);
});

test('sem IndexedDB: nada lança', async () => {
  assert.equal(await putPhoto('a', new Blob(['x'])), false);
  assert.equal(await getPhoto('a'), null);
  await assert.doesNotReject(deletePhoto('a'));
});
