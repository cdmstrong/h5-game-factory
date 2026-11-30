import { defineConfig } from 'vitest/config';

export default defineConfig({
    test: {
        include: ['framework/**/*.test.ts', 'templates/**/tests/unit/**/*.test.ts', 'tools/**/*.test.ts'],
        environment: 'node',
    },
});
