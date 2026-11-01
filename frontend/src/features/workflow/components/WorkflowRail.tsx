import { Download, FileUp, Gauge, Lock, ScanSearch, ShieldCheck, Table2 } from 'lucide-react';
import type { ReactNode } from 'react';

import { SideRail, type RailStep } from '@/components/layout/SideRail';

import { STEP_ORDER, reachableSteps, useWorkflow, type StepId } from '../model/store';

const ICON = 'size-4';
const META: Record<StepId, { label: string; icon: ReactNode }> = {
  upload: { label: 'Upload', icon: <FileUp aria-hidden className={ICON} strokeWidth={1.75} /> },
  preview: { label: 'Preview', icon: <Table2 aria-hidden className={ICON} strokeWidth={1.75} /> },
  detect: {
    label: 'Detect',
    icon: <ScanSearch aria-hidden className={ICON} strokeWidth={1.75} />,
  },
  risk: { label: 'Risk', icon: <Gauge aria-hidden className={ICON} strokeWidth={1.75} /> },
  protect: {
    label: 'Protect',
    icon: <ShieldCheck aria-hidden className={ICON} strokeWidth={1.75} />,
  },
  encrypt: { label: 'Encrypt', icon: <Lock aria-hidden className={ICON} strokeWidth={1.75} /> },
  download: {
    label: 'Download',
    icon: <Download aria-hidden className={ICON} strokeWidth={1.75} />,
  },
};

export function WorkflowRail({ busy = false }: { busy?: boolean }) {
  const step = useWorkflow((state) => state.step);
  const file = useWorkflow((state) => state.file);
  const analysis = useWorkflow((state) => state.analysis);
  const result = useWorkflow((state) => state.result);
  const goTo = useWorkflow((state) => state.goTo);
  const reachable = new Set(reachableSteps({ file, analysis, result }));
  const current = STEP_ORDER.indexOf(step);

  const steps: RailStep[] = STEP_ORDER.map((id, index) => ({
    id,
    label: META[id].label,
    icon: META[id].icon,
    state: id === step ? 'active' : index < current && reachable.has(id) ? 'done' : 'todo',
    available: reachable.has(id),
  }));

  return (
    <SideRail
      steps={steps}
      busy={busy}
      onSelect={(id) => {
        if (reachable.has(id as StepId)) goTo(id as StepId);
      }}
    />
  );
}
