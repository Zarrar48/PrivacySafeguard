import { AppShell } from '@/components/layout/AppShell';
import { BackendStatus, OfflineBanner } from '@/features/health';
import { InstallButton } from '@/features/install';
import { VaultGuard } from '@/features/vault';

import { AppRoutes } from './router';

export function App() {
  return (
    <AppShell status={<BackendStatus />} actions={<InstallButton />} banner={<OfflineBanner />}>
      <AppRoutes />
      <VaultGuard />
    </AppShell>
  );
}
