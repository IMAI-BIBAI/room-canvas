import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import { dependencyNotices } from './tools/write-licenses.mjs';

export default defineConfig(({ command }) => ({
  base: command === 'build' ? '/room-canvas/' : '/',
  plugins: [react(), tailwind(), dependencyNotices()],
  build: {
    rollupOptions: {
      output: {
        // 更新の少ないライブラリを別ファイルに分け、最初に読み込むファイルを小さくする（ブラウザーのキャッシュも効きやすくなる）。
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (/[\\/]node_modules[\\/](konva|react-konva)[\\/]/.test(id)) return 'konva';
          // react-reconciler・its-fine は 2D（Konva）と 3D（React Three Fiber）の両方が使うので React 側に入れる。
          if (/[\\/]node_modules[\\/](react|react-dom|scheduler|react-reconciler|its-fine)[\\/]/.test(id)) return 'react';
          return undefined;
        },
      },
    },
  },
}));
