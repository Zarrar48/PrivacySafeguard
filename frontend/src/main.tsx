import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { App } from '@/app/App';
import { Providers } from '@/app/providers';
import { listenForInstall } from '@/features/install';
import { registerServiceWorker } from '@/lib/serviceWorker';
import '@/styles/index.css';

listenForInstall();
registerServiceWorker();

const container = document.getElementById('root');
if (!container) throw new Error('Root element is missing from index.html');

createRoot(container).render(
  <StrictMode>
    <Providers>
      <App />
    </Providers>
  </StrictMode>,
);
