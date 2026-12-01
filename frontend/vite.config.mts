import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteStaticCopy } from 'vite-plugin-static-copy';

const cesiumBuildDir = 'node_modules/cesium/Build/Cesium';

export default defineConfig({
  plugins: [
    react(),
    viteStaticCopy({
      targets: [
        { src: `${cesiumBuildDir}/Workers`, dest: 'cesium' },
        { src: `${cesiumBuildDir}/ThirdParty`, dest: 'cesium' },
        { src: `${cesiumBuildDir}/Assets`, dest: 'cesium' },
        { src: `${cesiumBuildDir}/Widgets`, dest: 'cesium' },
      ],
    }),
  ],
});