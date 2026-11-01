import { create } from 'zustand';

import type {
  AnalyzeResponse,
  EntityType,
  FileSummary,
  Override,
  PolicyItem,
  ProcessEncryptResponse,
  ProtectRequest,
  ProtectionMethod,
} from '@/types/api';

export type StepId = 'upload' | 'preview' | 'detect' | 'risk' | 'protect' | 'encrypt' | 'download';

export const STEP_ORDER: StepId[] = [
  'upload',
  'preview',
  'detect',
  'risk',
  'protect',
  'encrypt',
  'download',
];

export interface PolicyChoice {
  method: ProtectionMethod;
  params: Record<string, string>;
}

export interface ProtectionOptionsState {
  saltedHash: boolean;
  redactionText: string;
}

export const DEFAULT_OPTIONS: ProtectionOptionsState = {
  saltedHash: true,
  redactionText: 'REDACTED',
};

export interface WorkflowState {
  step: StepId;
  file: FileSummary | null;
  analysis: AnalyzeResponse | null;
  overrides: Record<string, EntityType | null>;
  policy: Record<string, PolicyChoice>;
  options: ProtectionOptionsState;
  result: ProcessEncryptResponse | null;
  setFile: (file: FileSummary) => void;
  replaceSheet: (file: FileSummary) => void;
  setAnalysis: (analysis: AnalyzeResponse) => void;
  setOverride: (column: string, entity: EntityType | null | undefined) => void;
  setPolicy: (column: string, choice: PolicyChoice) => void;
  replacePolicy: (policy: Record<string, PolicyChoice>) => void;
  setOptions: (options: Partial<ProtectionOptionsState>) => void;
  setResult: (result: ProcessEncryptResponse) => void;
  goTo: (step: StepId) => void;
  reset: () => void;
}

const EMPTY = {
  step: 'upload' as StepId,
  file: null,
  analysis: null,
  overrides: {},
  policy: {},
  options: DEFAULT_OPTIONS,
  result: null,
};

function suggestedPolicy(analysis: AnalyzeResponse): Record<string, PolicyChoice> {
  return Object.fromEntries(
    analysis.suggested_policy.map((item) => [
      item.column,
      { method: item.method, params: item.params },
    ]),
  );
}

function mergePolicy(
  previous: AnalyzeResponse | null,
  next: AnalyzeResponse,
  current: Record<string, PolicyChoice>,
): Record<string, PolicyChoice> {
  const before = new Map(previous?.entities.map((entity) => [entity.column, entity.entity_type]));
  const merged = suggestedPolicy(next);
  for (const entity of next.entities) {
    const kept = current[entity.column];
    if (kept && before.get(entity.column) === entity.entity_type) merged[entity.column] = kept;
  }
  return merged;
}

export const useWorkflow = create<WorkflowState>()((set) => ({
  ...EMPTY,
  setFile: (file) => {
    set({ ...EMPTY, file, step: 'preview' });
  },
  replaceSheet: (file) => {
    set({ file, analysis: null, overrides: {}, policy: {}, result: null });
  },
  setAnalysis: (analysis) => {
    set((state) => ({
      analysis,
      policy: mergePolicy(state.analysis, analysis, state.policy),
    }));
  },
  setOverride: (column, entity) => {
    set((state) => {
      const overrides = { ...state.overrides };
      if (entity === undefined) delete overrides[column];
      else overrides[column] = entity;
      return { overrides };
    });
  },
  setPolicy: (column, choice) => {
    set((state) => ({ policy: { ...state.policy, [column]: choice } }));
  },
  replacePolicy: (policy) => {
    set({ policy });
  },
  setOptions: (options) => {
    set((state) => ({ options: { ...state.options, ...options } }));
  },
  setResult: (result) => {
    set({ result, step: 'download' });
  },
  goTo: (step) => {
    set({ step });
  },
  reset: () => {
    set({ ...EMPTY });
  },
}));

// --- Selectors ---
export function overridesPayload(overrides: Record<string, EntityType | null>): Override[] {
  return Object.entries(overrides).map(([column, entity_type]) => ({ column, entity_type }));
}

export function policyPayload(policy: Record<string, PolicyChoice>): PolicyItem[] {
  return Object.entries(policy).map(([column, choice]) => ({
    column,
    method: choice.method,
    params: choice.params,
  }));
}

export function reachableSteps(
  state: Pick<WorkflowState, 'file' | 'analysis' | 'result'>,
): StepId[] {
  const reachable: StepId[] = ['upload'];
  if (state.file) reachable.push('preview', 'detect');
  if (state.analysis) reachable.push('risk', 'protect', 'encrypt');
  if (state.result) reachable.push('download');
  return reachable;
}

export function buildProtectRequest(
  state: Pick<WorkflowState, 'file' | 'overrides' | 'policy' | 'options'>,
): ProtectRequest {
  return {
    sheet: state.file?.selected_sheet ?? null,
    overrides: overridesPayload(state.overrides),
    policy: policyPayload(state.policy),
    options: {
      salted_hash: state.options.saltedHash,
      redaction_text: state.options.redactionText,
    },
  };
}
