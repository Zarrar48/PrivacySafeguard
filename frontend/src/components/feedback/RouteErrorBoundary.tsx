import { Component, type ReactNode } from 'react';

import { Button } from '@/components/ui/Button';

import { ErrorState } from './ErrorState';

interface RouteErrorBoundaryProps {
  children: ReactNode;
}

interface RouteErrorBoundaryState {
  hasError: boolean;
}

export class RouteErrorBoundary extends Component<
  RouteErrorBoundaryProps,
  RouteErrorBoundaryState
> {
  state: RouteErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): RouteErrorBoundaryState {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <ErrorState
          title="The page could not be loaded"
          message="Reload the page to try again, or use the navigation to open another page."
          action={
            <Button
              onClick={() => {
                globalThis.location.reload();
              }}
            >
              Reload page
            </Button>
          }
        />
      );
    }
    return this.props.children;
  }
}
