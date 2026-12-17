import { defineConfig } from 'vitest/config'
import config from './vite.config.ts'

export default defineConfig({
	define: { ...config.define },
	test: {
		environment: 'jsdom',
		include: ['test/**/*.test.ts'],
		exclude: ['test/open-graph.test.ts', 'test/adr.test.ts'],
	},
})
