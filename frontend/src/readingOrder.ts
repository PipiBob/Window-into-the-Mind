import type {Candidate, Manifest, Question, SourceRef} from './types';

export interface PassageGroup {candidate: Candidate; indices: number[]; label?: string}

export function firstSource(ref: SourceRef): [string, number] {
  return typeof ref === 'string' ? [ref, 0] : [ref[0], ref[1]];
}

export function containsSource(question: Question, id: string, index: number) {
  return question.sources.some(ref => typeof ref === 'string' ? ref === id : ref[0] === id && ref[1] === index);
}

export function questionTitle(question: Question, candidates: Map<string, Candidate>) {
  const [id, index] = firstSource(question.sources[0]);
  return question.title ?? candidates.get(id)!.anchors[index].text;
}

export function questionGroups(question: Question, candidates: Map<string, Candidate>): PassageGroup[] {
  // An original question is already printed as the clickable heading.
  return question.sources.slice(question.title ? 0 : 1).map(ref => {
    const [id, index] = firstSource(ref);
    const candidate = candidates.get(id)!;
    return {candidate, label: typeof ref === 'string' ? undefined : ref[2], indices: typeof ref === 'string' ? candidate.anchors.map((_, i) => i) : [index]};
  });
}

export function documentGroups(data: Manifest, visible: Set<string>): PassageGroup[] {
  const ordered = data.candidates.filter(candidate => visible.has(candidate.id))
    .flatMap(candidate => candidate.anchors.map((anchor, index) => ({candidate, anchor, index})))
    .sort((a, b) => a.anchor.page - b.anchor.page ||
      (data.candidateOrder === 'document' ? 0 : a.anchor.boxes[0][1] - b.anchor.boxes[0][1]));
  const groups: PassageGroup[] = [];
  for (const {candidate, index} of ordered) {
    const previous = groups.at(-1);
    if (previous?.candidate === candidate) previous.indices.push(index);
    else groups.push({candidate, indices: [index]});
  }
  return groups;
}
