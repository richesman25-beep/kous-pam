import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig(({ isSsrBuild }) => ({
  build: isSsrBuild
    ? {}
    : {
        rollupOptions: {
          input: {
            index: resolve('index.html'),
            account: resolve('account.html'),
            carte: resolve('carte.html'),
          },
        },
      },
}));
