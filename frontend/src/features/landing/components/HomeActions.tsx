import { FlaskConical, Lock, LockOpen } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';

import { ErrorState } from '@/components/feedback/ErrorState';
import { Button, buttonStyles } from '@/components/ui/Button';
import { useSampleUpload } from '@/features/upload';

export function HomeActions() {
  const navigate = useNavigate();
  const sample = useSampleUpload(() => {
    void navigate('/protect');
  });
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-3">
        <Link to="/protect" className={buttonStyles({ size: 'lg' })}>
          <Lock aria-hidden className="size-5" strokeWidth={1.75} />
          Protect & Encrypt
        </Link>
        <Link to="/decrypt" className={buttonStyles({ size: 'lg', variant: 'secondary' })}>
          <LockOpen aria-hidden className="size-5" strokeWidth={1.75} />
          Decrypt
        </Link>
        <Button
          size="lg"
          variant="ghost"
          loading={sample.isPending}
          icon={<FlaskConical aria-hidden className="size-5" strokeWidth={1.75} />}
          onClick={() => {
            sample.mutate();
          }}
        >
          Try with sample data
        </Button>
      </div>
      {sample.isError && (
        <ErrorState
          title="The sample file could not be loaded"
          message={sample.error.message}
          onRetry={() => {
            sample.mutate();
          }}
        />
      )}
    </div>
  );
}
