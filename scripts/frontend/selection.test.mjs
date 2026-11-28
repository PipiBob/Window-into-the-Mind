import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultState, selectedIds, blockChoices} from '../../frontend/src/selection.ts';

// Two reading stops with different supporting passages: changing stops must
// replace the expanded context without losing the paper's main reading path.
const data = {
  opening: ['question'],
  route: [
    {id: 'finding', context: ['method', 'limit']},
    {id: 'replication', context: ['followup']},
  ],
  candidates: [
    ['question', 'objective'], ['finding', 'result'], ['replication', 'result'],
    ['method', 'method'], ['limit', 'caveat'], ['followup', 'method'],
  ].map(([id, role]) => ({id, role, anchors: [], related_to: []})),
};
const visible = state => [...selectedIds(data, state)].sort();

test('guided reading keeps the main path and expands only the active stop context', () => {
  const state = defaultState();
  assert.deepEqual(visible(state), ['finding', 'question', 'replication']);
  state.stopIndex = 0;
  assert.deepEqual(visible(state), ['finding', 'limit', 'method', 'question', 'replication']);
  state.stopIndex = 1;
  assert.deepEqual(visible(state), ['finding', 'followup', 'question', 'replication']);
});

test('Explore filters and local removals do not erase the guided reading path', () => {
  const state = defaultState();
  state.mode = 'explore';
  state.enabled.delete('method');
  state.overrides.set('finding', false);
  assert.deepEqual(visible(state), ['limit', 'question', 'replication']);
  state.mode = 'focus';
  state.stopIndex = 0;
  assert.deepEqual(visible(state), ['finding', 'limit', 'method', 'question', 'replication']);
  state.mode = 'explore';
  assert.deepEqual(visible(state), ['limit', 'question', 'replication']);
});

test('explicit source navigation reveals a filtered passage, but Original hides everything', () => {
  const state = defaultState();
  state.mode = 'explore';
  state.enabled.delete('method');
  state.overrides.set('method', false);
  state.selected = 'method';
  assert(selectedIds(data, state).has('method'));
  assert(!selectedIds(data, state).has('followup'));
  state.mode = 'original';
  assert.deepEqual(visible(state), []);
});

test('paragraph controls respect block membership, enabled roles and the navigation target', () => {
  const state = defaultState();
  state.mode = 'explore';
  state.enabled.delete('caveat');
  state.overrides.set('method', false);
  state.selected = 'finding';
  const block = {candidate_ids: ['finding', 'method', 'limit']};
  const choices = blockChoices(block, data, state);
  assert.equal(choices.add?.id, 'method');
  assert.equal(choices.remove, undefined);
  state.overrides.delete('method');
  assert.equal(blockChoices(block, data, state).add, undefined);
  assert.equal(blockChoices(block, data, state).remove?.id, 'method');
  assert.deepEqual(blockChoices({candidate_ids: []}, data, state), {add: undefined, remove: undefined});
});

test('paper selection state is independent between sessions', () => {
  const first = defaultState(), second = defaultState();
  first.enabled.clear();
  first.overrides.set('finding', false);
  first.stopIndex = 1;
  assert.equal(second.enabled.size, 5);
  assert.equal(second.overrides.size, 0);
  assert.equal(second.stopIndex, -1);
});

import {existsSync, readFileSync} from 'node:fs';
import {containsSource, documentGroups, firstSource, questionGroups, questionTitle} from '../../frontend/src/readingOrder.ts';
const read = path => JSON.parse(readFileSync(new URL('../../' + path, import.meta.url)));
for (const paper of read('research/semantic-guided-skimming/papers.json').papers) {
  const guide = paper.development_guide;
  if (!guide?.questions) continue;
  test(paper.id + ': both reading orders resolve to the same translated PDF anchors', () => {
    const local = existsSync(new URL('../../' + guide.path, import.meta.url));
    const data = read(local ? guide.path : paper.remote_guide.path);
    const zh = read(guide.path.replace('.json', '-zh-CN.json')).passages;
    const byId = new Map(data.candidates.map(c => [c.id, c]));
    const document = documentGroups(data, new Set(byId.keys()))
      .flatMap(({candidate, indices}) => indices.map(i => [candidate.id, i]));
    assert.deepEqual(document, data.candidates.flatMap(c => c.anchors.map((_, i) => [c.id, i])));
    const guided = [];
    for (const q of guide.questions) {
      if (q.title || local) {
        const title = questionTitle(q, byId);
        assert.ok(title.endsWith('?'));
        assert.ok(guide.labelsZh[title]);
      }
      if (!q.title) {
        assert.ok(Array.isArray(q.sources[0]));
        guided.push(firstSource(q.sources[0]));
      }
      for (const {candidate, indices, label} of questionGroups(q, byId)) {
        assert.ok(guide.labelsZh[label ?? candidate.label]);
        for (const i of indices) {
          const a = candidate.anchors[i];
          assert.ok((a.text || a.text_range) && a.boxes?.length && /[\u3400-\u9fff]/u.test(zh[candidate.id][i]));
          assert.ok(containsSource(q, candidate.id, i));
          guided.push([candidate.id, i]);
        }
      }
    }
    assert.deepEqual(guided.map(JSON.stringify).sort(), document.map(JSON.stringify).sort());
    for (const stop of data.route.filter(s => s.visual?.length)) {
      const last = byId.get(stop.id).anchors.length - 1;
      assert.equal(guide.questions.filter(q => containsSource(q, stop.id, last)).length, 1);
    }
  });
}
