import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { env } from 'node:process'
import { precompile } from '@ark/aot/unplugin'
import type { HtmlTagDescriptor } from 'vite'
import { defineConfig } from 'vitest/config'
import { localizeHtml } from './scripts/localize-html.ts'
import { openGraph, pageRoute } from './scripts/open-graph.ts'
import baseline from './test-baseline.json' with { type: 'json' }

const buildId = env.GITHUB_SHA?.slice(0, 12) ?? `local-${Date.now()}`
const repository = env.GITHUB_REPOSITORY ?? 'nerdalytics/news'

const readerTheme = readFileSync('app/theme.js', 'utf8').replaceAll('\r\n', '\n')

function securityPolicy(splash: string): HtmlTagDescriptor[] {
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
		precompile.vite(),
		{
			name: 'page-head',
			transformIndexHtml(html, { path, server }) {
				const splash = pageRoute(path) === 'app/' ? readerTheme : ''
				const tags: HtmlTagDescriptor[] = server ? [] : securityPolicy(splash)
				if (splash) tags.push({ tag: 'script', children: splash })
				tags.push(...openGraph(path, repository))
				return { html: localizeHtml(html), tags }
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
		coverage: {
			provider: 'v8',
			include: ['src/**/*.{ts,mjs}', 'scripts/hosted/**/*.mjs', 'app/theme.js', 'scripts/*.ts'],
			exclude: ['**/*.d.ts'],
			reporter: ['text', 'json-summary', 'html'],
			thresholds: baseline.coverage,
		},
		include: ['test/**/*.test.ts'],
	},
})
