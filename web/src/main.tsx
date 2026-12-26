import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import './index.css';
import { AuthProvider } from './shared/auth';
import { ThemeProvider } from './shared/theme';
import { ToastProvider } from './shared/components/Toast';
import App from './App';

// Auto-reload once when a new deploy replaces hashed lazy-route chunks in an already-open tab
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  const key = 'fg_chunk_reloaded_at';
  const last = Number(sessionStorage.getItem(key) || '0');
  if (Date.now() - last > 10_000) {
    sessionStorage.setItem(key, String(Date.now()));
    window.location.reload();
  }
});

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <App />
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  </React.StrictMode>,
);
