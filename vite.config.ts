import os from 'node:os';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  devtools: {
    apply: 'serve',
  },
  test: {
    maxWorkers: Math.max(1, Math.min(4, os.cpus().length)),
    isolate: false,
  },
});
