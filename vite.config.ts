import { defineConfig } from 'vitest/config'
import { localizeHtml } from './scripts/localize-html.ts'
import { openGraph } from './scripts/open-graph.ts'

const buildId = process.env.GITHUB_SHA?.slice(0, 12) ?? `local-${Date.now()}`
const repository = process.env.GITHUB_REPOSITORY ?? 'nerdalytics/news'

export default defineConfig({
	base: './',
	build: {
		target: 'es2023',
		rolldownOptions: { input: ['index.html', 'app/index.html', 'welcome/index.html'] },
	},
	define: {
		__BUILD_ID__: JSON.stringify(buildId),
		__REPOSITORY__: JSON.stringify(repository),
	},
	plugins: [
		{
			name: 'english-html',
			transformIndexHtml(html, { path }) {
				return { html: localizeHtml(html), tags: openGraph(path, repository) }
			},
		},
		{
			name: 'version-file',
			generateBundle() {
				this.emitFile({
					fileName: 'version.json',
					source: JSON.stringify({ build: buildId }),
					type: 'asset',
				})
			},
		},
	],
	test: {
		environment: 'jsdom',
		include: ['test/**/*.test.ts'],
	},
})
