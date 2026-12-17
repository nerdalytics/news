import config from './stryker.config.mjs'

export default {
	...config,
	mutate: ['src/**/*.{ts,mjs}', '!src/**/*.d.ts', 'scripts/hosted/**/*.mjs'],
	vitest: { configFile: 'vitest.mutation-all.ts', pool: 'threads', related: false },
	thresholds: { high: 90, low: 75, break: null },
}
