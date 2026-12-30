import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { lazy, Suspense, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RouteErrorBoundary } from './RouteErrorBoundary';

const INTERNAL_ERROR = 'Private exception: /server/internal/path and secret-token';

function BrokenPage(): ReactNode {
  throw new Error(INTERNAL_ERROR);
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('RouteErrorBoundary', () => {
  it('renders healthy routed content', () => {
    render(
      <RouteErrorBoundary>
        <h1>Working page</h1>
      </RouteErrorBoundary>,
    );
    expect(screen.getByRole('heading', { name: 'Working page' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('announces a render failure without exposing exception details', () => {
    render(
      <RouteErrorBoundary>
        <BrokenPage />
      </RouteErrorBoundary>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('The page could not be loaded');
    expect(screen.getByRole('alert')).toHaveTextContent('Reload the page to try again');
    expect(document.body).not.toHaveTextContent(INTERNAL_ERROR);
  });

  it('recovers from a rejected lazy route after showing its loading state', async () => {
    const FailedRoute = lazy(() => Promise.reject(new Error(INTERNAL_ERROR)));
    render(
      <RouteErrorBoundary>
        <Suspense fallback={<p role="status">Loading page</p>}>
          <FailedRoute />
        </Suspense>
      </RouteErrorBoundary>,
    );
    expect(screen.getByRole('status')).toHaveTextContent('Loading page');
    expect(await screen.findByRole('alert')).toHaveTextContent('The page could not be loaded');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(INTERNAL_ERROR);
    expect(screen.getByRole('button', { name: 'Reload page' })).toBeEnabled();
  });

  it.each(['{Enter}', ' '])('reloads the page using the keyboard with %s', async (key) => {
    const reload = vi.fn();
    vi.stubGlobal('location', { reload });
    const user = userEvent.setup();
    render(
      <RouteErrorBoundary>
        <BrokenPage />
      </RouteErrorBoundary>,
    );
    await user.tab();
    expect(screen.getByRole('button', { name: 'Reload page' })).toHaveFocus();
    await user.keyboard(key);
    expect(reload).toHaveBeenCalledOnce();
  });
});
