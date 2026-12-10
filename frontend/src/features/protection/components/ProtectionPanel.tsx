import { useWorkflow } from '@/features/workflow';

import { useProtectPreview } from '../hooks/useProtectPreview';
import { buildPreset, PRESET_IDS } from '../model/presets';
import { ProtectionSettings } from './ProtectionSettings';

export function ProtectionPanel() {
  const file = useWorkflow((state) => state.file);
  const analysis = useWorkflow((state) => state.analysis);
  const policy = useWorkflow((state) => state.policy);
  const setPolicy = useWorkflow((state) => state.setPolicy);
  const replacePolicy = useWorkflow((state) => state.replacePolicy);
  const { data, error } = useProtectPreview();

  if (!file || !analysis) return null;
  const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
  const activePreset =
    PRESET_IDS.find((id) => same(buildPreset(id, analysis.suggested_policy), policy)) ?? null;

  return (
    <ProtectionSettings
      entities={analysis.entities}
      policy={policy}
      columns={file.preview.columns}
      firstRow={file.preview.rows[0] ?? []}
      riskBefore={analysis.risk_before}
      preview={data}
      error={error}
      activePreset={activePreset}
      onChoice={setPolicy}
      onPreset={(id) => {
        replacePolicy(buildPreset(id, analysis.suggested_policy));
      }}
    />
  );
}
