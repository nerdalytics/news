import { createHash } from 'node:crypto'
import { defineConfig } from 'vitest/config'
import { localizeHtml } from './scripts/localize-html.ts'
import { openGraph } from './scripts/open-graph.ts'

const buildId = process.env.GITHUB_SHA?.slice(0, 12) ?? `local-${Date.now()}`
const repository = process.env.GITHUB_REPOSITORY ?? 'nerdalytics/news'

const SPLASH_SCRIPT = /<script>([\s\S]*?)<\/script>/

function securityPolicy(html: string) {
	const splash = SPLASH_SCRIPT.exec(html)?.[1]
	const hash = splash ? ` 'sha256-${createHash('sha256').update(splash).digest('base64')}'` : ''
	const content = [
		"default-src 'none'",
		"base-uri 'none'",
		"form-action 'none'",
		`script-src 'self'${hash}`,
		"style-src 'self' 'unsafe-inline'",
		"img-src 'self' https: data:",
		"connect-src 'self' https:",
		"font-src 'self' data:",
		"manifest-src 'self'",
	].join('; ')
	return [
		{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content } },
		{ tag: 'meta', attrs: { name: 'referrer', content: 'no-referrer' } },
	]
}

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
			name: 'security-policy',
			apply: 'build',
			transformIndexHtml: {
				order: 'post',
				handler: securityPolicy,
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
