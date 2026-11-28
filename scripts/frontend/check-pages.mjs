import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readdirSync, readFileSync} from 'node:fs';

const read = filename => readFileSync(new URL(`../../${filename}`, import.meta.url));
const parse = filename => JSON.parse(read(filename));
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const {papers} = parse('research/semantic-guided-skimming/papers.json');
const allowed = papers.filter(paper => paper.redistribution === true || paper.remote_guide).map(paper => paper.id);
const catalog = parse('dist-pages/demo/papers.json');
assert.deepEqual(catalog.map(paper => paper.id), allowed);
assert.deepEqual(readdirSync(new URL('../../dist-pages/demo/', import.meta.url)).sort(), [...allowed, 'papers.json'].sort());
for (const entry of catalog) {
  const paper = papers.find(paper => paper.id === entry.id);
  const remote = paper.redistribution !== true;
  const presentation = paper.development_guide ?? paper.local_guide;
  const guide = remote ? paper.remote_guide : presentation;
  const skill = guide?.skill ?? 'academic-skimming/3';
  const basename = `${skill.replace('/', '-v')}${remote ? '-reference' : ''}`;
  assert.equal(entry.skill, skill);
  assert.deepEqual(entry.questions, presentation?.questions);
  assert.deepEqual(entry.labelsZh, presentation?.labelsZh);
  assert.equal(entry.annotations, `demo/${entry.id}/${basename}.json`);
  assert.equal(entry.translations, `demo/${entry.id}/${basename}-zh-CN.json`);
  const guideBytes = read(`dist-pages/${entry.annotations}`);
  const manifest = JSON.parse(guideBytes);
  assert.equal(digest(guideBytes), guide?.sha256 ?? paper.annotations_sha256);
  assert.equal(manifest.provenance.skill, skill);
  assert.equal(manifest.source.sha256, paper.pdf_sha256);
  const translationSource = presentation?.path ?? `research/semantic-guided-skimming/${entry.id}-annotations.json`;
  const translationBytes = read(`dist-pages/${entry.translations}`);
  assert.deepEqual(translationBytes, read(translationSource.replace(/\.json$/, '-zh-CN.json')));
  assert.equal(JSON.parse(translationBytes).annotationSha256, presentation?.sha256 ?? paper.annotations_sha256);
  const files = [`${basename}.json`, `${basename}-zh-CN.json`];
  if (remote) {
    assert.equal(entry.pdf, paper.source_url);
    assert.equal(entry.pdf, paper.remote_pdf);
    assert(manifest.candidates.every(candidate => candidate.anchors.every(anchor =>
      !Object.hasOwn(anchor, 'text') && (anchor.text_range || anchor.region))));
  } else {
    assert.equal(entry.pdf, `demo/${entry.id}/source.pdf`);
    assert.equal(digest(read(`dist-pages/${entry.pdf}`)), paper.pdf_sha256);
    files.push('source.pdf');
  }
  assert.deepEqual(readdirSync(new URL(`../../dist-pages/demo/${entry.id}/`, import.meta.url)).sort(), files.sort());
}
console.log('Verified the v10 Pages catalog, PDF sources, reference-only remote guide, and original translation files.');
