import { beforeEach, describe, expect, it } from 'vitest';

import { makeAnalysis, makeFile, makeResult } from '@/test/factories';

import {
  STEP_ORDER,
  buildProtectRequest,
  overridesPayload,
  policyPayload,
  reachableSteps,
  useWorkflow,
} from './store';

beforeEach(() => {
  useWorkflow.getState().reset();
});

describe('workflow store', () => {
  it('starts empty on the upload step', () => {
    const state = useWorkflow.getState();
    expect(state.step).toBe('upload');
    expect(state.file).toBeNull();
    expect(state.policy).toEqual({});
    expect(STEP_ORDER).toHaveLength(7);
  });

  it('moves to the preview step when a file is uploaded and clears older work', () => {
    const { setFile, setAnalysis, setFile: again } = useWorkflow.getState();
    setFile(makeFile());
    setAnalysis(makeAnalysis());
    again(makeFile({ filename: 'other.csv' }));
    const state = useWorkflow.getState();
    expect(state.file?.filename).toBe('other.csv');
    expect(state.analysis).toBeNull();
    expect(state.step).toBe('preview');
  });

  it('seeds the policy from the suggestion and keeps user choices when overrides re-run the analysis', () => {
    const state = useWorkflow.getState();
    state.setFile(makeFile());
    state.setAnalysis(makeAnalysis());
    expect(useWorkflow.getState().policy.cnic?.method).toBe('fernet');
    state.setPolicy('cnic', { method: 'saes' });
    state.setAnalysis(makeAnalysis());
    expect(useWorkflow.getState().policy.cnic?.method).toBe('saes');
  });

  it('falls back to the suggestion when the entity type of a column changes', () => {
    const state = useWorkflow.getState();
    state.setAnalysis(makeAnalysis());
    state.setPolicy('age', { method: 'none' });
    const changed = makeAnalysis();
    const [, , age] = changed.entities;
    if (age) age.entity_type = 'SALARY';
    state.setAnalysis(changed);
    expect(useWorkflow.getState().policy.age?.method).toBe('fernet');
  });

  it('records and removes overrides', () => {
    const state = useWorkflow.getState();
    state.setOverride('age', null);
    state.setOverride('city', 'LOCATION');
    expect(overridesPayload(useWorkflow.getState().overrides)).toEqual([
      { column: 'age', entity_type: null },
      { column: 'city', entity_type: 'LOCATION' },
    ]);
    state.setOverride('age', undefined);
    expect(useWorkflow.getState().overrides).toEqual({ city: 'LOCATION' });
  });

  it('replaces the policy and builds the request without extra options', () => {
    const state = useWorkflow.getState();
    state.setFile(makeFile());
    state.replacePolicy({ cnic: { method: 'monoalphabetic' } });
    expect(policyPayload(useWorkflow.getState().policy)).toEqual([
      { column: 'cnic', method: 'monoalphabetic' },
    ]);
    expect(buildProtectRequest(useWorkflow.getState())).toEqual({
      sheet: null,
      overrides: [],
      policy: [{ column: 'cnic', method: 'monoalphabetic' }],
    });
  });

  it('jumps to the download step with a result and resets everything', () => {
    const state = useWorkflow.getState();
    state.setResult(makeResult());
    expect(useWorkflow.getState().step).toBe('download');
    state.goTo('protect');
    expect(useWorkflow.getState().step).toBe('protect');
    state.reset();
    expect(useWorkflow.getState().result).toBeNull();
  });

  it('drops analysis and policy when another sheet is chosen', () => {
    const state = useWorkflow.getState();
    state.setFile(makeFile());
    state.setAnalysis(makeAnalysis());
    state.replaceSheet(makeFile({ selected_sheet: 'Other' }));
    expect(useWorkflow.getState().analysis).toBeNull();
    expect(useWorkflow.getState().policy).toEqual({});
    expect(useWorkflow.getState().file?.selected_sheet).toBe('Other');
  });

  it('computes which steps can be opened', () => {
    expect(reachableSteps({ file: null, analysis: null, result: null })).toEqual(['upload']);
    expect(reachableSteps({ file: makeFile(), analysis: null, result: null })).toEqual([
      'upload',
      'preview',
      'detect',
    ]);
    expect(
      reachableSteps({ file: makeFile(), analysis: makeAnalysis(), result: makeResult() }),
    ).toEqual(STEP_ORDER);
  });
});
