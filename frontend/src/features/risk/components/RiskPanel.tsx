import { useWorkflow } from '@/features/workflow';

import { RiskScoreCard } from './RiskScoreCard';

export function RiskPanel() {
  const analysis = useWorkflow((state) => state.analysis);
  if (!analysis) return null;
  return <RiskScoreCard title="Privacy risk before protection" risk={analysis.risk_before} />;
}
