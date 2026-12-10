import { useLocation } from 'react-router-dom';

import { useLockOnLeave } from '../hooks/useVault';
import { LockPrompt } from './LockPrompt';

export function VaultGuard() {
  const { pathname } = useLocation();
  useLockOnLeave(pathname);
  return <LockPrompt pathname={pathname} />;
}
