export type Role = 'objective' | 'novelty' | 'method' | 'result' | 'caveat';
export type Box = [number, number, number, number];
export interface Anchor {page: number; boxes: Box[]; text: string; region?: string; text_range?: [number, number]; text_spacing?: [number, number, string][]}
export interface Candidate {id: string; role: Role; anchors: Anchor[]; label: string; purpose?: string; related_to: string[]}
export interface Block {id: string; page: number; box: Box; candidate_ids: string[]}
export interface VisualEvidence {label: string; page: number; box: Box; note?: string}
export interface Stop {id: string; title: string; context: string[]; note?: string; visual?: VisualEvidence[]}
export type SourceRef = string | [string, number, string?];
export interface Question {title?: string; sources: SourceRef[]}
export interface Paper {labelsZh?: Record<string, string>; questions?: Question[]; id: string; title: string; shortTitle: string; skill: string; annotations: string; translations?: string; pdf: string}
export interface Manifest {questions?: Question[]; id: string; candidateOrder?: 'document'; candidates: Candidate[]; blocks: Block[]; pages: unknown[]; source: {sha256: string}; opening: string[]; opening_note?: string; route: Stop[]; provenance: {skill: string}}
export type Mode = 'focus' | 'explore' | 'original';
export interface Selection {mode: Mode; enabled: Set<Role>; overrides: Map<string, boolean>; selected: string | null; stopIndex: number}
export interface Snapshot {passagesZh?: Record<string, string[]>; library: Paper[]; paper: string; data: Manifest | null; selection: Selection | null; ready: boolean; page: number; pages: number; status: string; original: string}
