import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import './index.css';
import App from './App';
import { bootLeague } from './engine/storage';
import { dispatchOverlayBack } from './utils/overlayBack';
import { suspendAudio } from './utils/sfx';

// Register offline PWA service worker for standalone mobile browser / Add-to-Home-Screen play
if ('serviceWorker' in navigator && import.meta.env.PROD && !Capacitor.isNativePlatform()) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // Ignore registration failure on file:// origins
    });
  });
}

// Native Android hardware Back button / edge-swipe navigation support via Capacitor
if (Capacitor.isNativePlatform()) {
  CapApp.addListener('backButton', ({ canGoBack }) => {
    if (dispatchOverlayBack()) return;
    if (canGoBack && window.location.hash && window.location.hash !== '#/dashboard') {
      window.history.back();
    } else if (window.location.hash && window.location.hash !== '#/dashboard') {
      window.location.hash = '#/dashboard';
    } else {
      CapApp.exitApp();
    }
  });
  CapApp.addListener('appStateChange', ({ isActive }) => {
    if (!isActive) suspendAudio();
  });
}

bootLeague().then((boot) => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App boot={boot} />
    </StrictMode>
  );
});
