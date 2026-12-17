import { defineConfig } from 'vitest/config'
import config from './vite.config.ts'

export default defineConfig({
	define: { ...config.define },
	test: {
		environment: 'jsdom',
		setupFiles: ['test/mutation-setup.ts'],
		include: [
			'test/age-range.test.ts',
			'test/reading.test.ts',
			'test/swipe.test.ts',
			'test/hosted-*.test.ts',
		],
	},
})
