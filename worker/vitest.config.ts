import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const sharedDomainSrc = path.resolve(__dirname, '../packages/domain/src');

export default defineConfig({
  resolve: {
    alias: [
      { find: /^@roku-pack\/domain$/, replacement: path.join(sharedDomainSrc, 'index.ts') },
      { find: /^@roku-pack\/domain\/(.*)$/, replacement: path.join(sharedDomainSrc, '$1') },
    ],
  },
});
