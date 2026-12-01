import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';

(window as unknown as { CESIUM_BASE_URL: string }).CESIUM_BASE_URL =
  'https://cesium.com/downloads/cesiumjs/releases/1.127/Build/Cesium/';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);