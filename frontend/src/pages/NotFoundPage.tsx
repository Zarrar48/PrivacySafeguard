import { Link } from 'react-router-dom';

import { EmptyState } from '@/components/feedback/EmptyState';
import { Button } from '@/components/ui/Button';

export default function NotFoundPage() {
  return (
    <EmptyState
      title="This page does not exist"
      description="The address may be mistyped, or the page was moved. Start from the home page."
      action={
        <Link to="/">
          <Button variant="secondary" tabIndex={-1}>
            Go to home
          </Button>
        </Link>
      }
    />
  );
}
