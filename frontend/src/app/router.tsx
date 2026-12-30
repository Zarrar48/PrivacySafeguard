import { lazy, Suspense } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';

import { RouteErrorBoundary } from '@/components/feedback/RouteErrorBoundary';
import { Skeleton } from '@/components/feedback/Skeleton';

const HomePage = lazy(() => import('@/pages/HomePage'));
const ProtectPage = lazy(() => import('@/pages/ProtectPage'));
const DecryptPage = lazy(() => import('@/pages/DecryptPage'));
const HistoryPage = lazy(() => import('@/pages/HistoryPage'));
const NotFoundPage = lazy(() => import('@/pages/NotFoundPage'));
const KitPage = import.meta.env.DEV ? lazy(() => import('@/pages/KitPage')) : null;

function PageFallback() {
  return (
    <div className="flex flex-col gap-4" role="status" aria-label="Loading page">
      <Skeleton className="h-10 w-1/3" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}

export function AppRoutes() {
  const { pathname } = useLocation();
  return (
    <RouteErrorBoundary key={pathname}>
      <Suspense fallback={<PageFallback />}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/protect" element={<ProtectPage />} />
          <Route path="/decrypt" element={<DecryptPage />} />
          <Route path="/history" element={<HistoryPage />} />
          {KitPage && <Route path="/__kit" element={<KitPage />} />}
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
    </RouteErrorBoundary>
  );
}
