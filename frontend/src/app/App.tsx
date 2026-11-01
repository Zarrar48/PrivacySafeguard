import { AppShell } from '@/components/layout/AppShell';
import { BackendStatus, OfflineBanner } from '@/features/health';

import { AppRoutes } from './router';

export function App() {
  return (
    <AppShell status={<BackendStatus />} banner={<OfflineBanner />}>
      <AppRoutes />
    </AppShell>
  );
}
