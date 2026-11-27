import { createRoot } from 'react-dom/client';
import { RealtimeProvider } from '@neon/realtime-react';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { neonRealtimeClient } from './lib/neonRealtimeClient';
import './index.css';

if (import.meta.env.DEV && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.getRegistrations().then((regs) => {
    for (const reg of regs) {
      const scriptUrl = reg.active?.scriptURL || reg.installing?.scriptURL || reg.waiting?.scriptURL || '';
      if (!scriptUrl.endsWith('/sw-push.js')) {
        void reg.unregister();
      }
    }
  });
} else if ('serviceWorker' in navigator) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  let reloadedForUpdate = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloadedForUpdate) return;
    reloadedForUpdate = true;
    window.location.reload();
  });

  registerSW({
    immediate: true,
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      void registration.update();
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          void registration.update();
        }
      });
    },
  });
}

const rootElement = document.getElementById('root')!;
createRoot(rootElement).render(
  neonRealtimeClient ? (
    <RealtimeProvider client={neonRealtimeClient}>
      <App />
    </RealtimeProvider>
  ) : (
    <App />
  )
);
