import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { AppErrorBoundary } from './components/common/AppErrorBoundary.tsx';
import './index.css';

// Server-rendered SEO copy lives inside #root for crawlers. Remove it before
// the client mounts so visitors never see the unstyled fallback text.
document.getElementById('seo-prerender')?.remove();

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>
);
