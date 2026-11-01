import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';

import { Skeleton } from '@/components/feedback/Skeleton';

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
  return (
    <Suspense fallback={<PageFallback />}>
      <Routes>
        {KitPage && <Route path="/__kit" element={<KitPage />} />}
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  );
}
