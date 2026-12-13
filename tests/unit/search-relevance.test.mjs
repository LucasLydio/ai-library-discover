import {test} from 'node:test';
import assert from 'node:assert/strict';
import {selectRelevantBooks} from '../../db/semantic-search.mjs';

test('a strong Git match is not padded with four weak technology matches', () => {
  const books=[{title:'Git',similarity:.5069},{title:'Web',similarity:.2529},{title:'Legacy',similarity:.244}];
  assert.deepEqual(selectRelevantBooks(books,5).map(b=>b.title),['Git']);
});
test('out-of-catalog requests return no close matches', () => {
  assert.deepEqual(selectRelevantBooks([{similarity:.2022},{similarity:.1668}],5),[]);
  assert.deepEqual(selectRelevantBooks([],5),[]);
});
test('multiple strong matches remain ordered, bounded and above the relative floor', () => {
  const books=[{title:'AI',similarity:.4504},{title:'Deep learning',similarity:.3639},{title:'Interpretability',similarity:.3454},{title:'Marginal',similarity:.3349}];
  assert.deepEqual(selectRelevantBooks(books,5).map(b=>b.title),['AI','Deep learning','Interpretability']);
  assert.equal(selectRelevantBooks(books,2).length,2);
});
