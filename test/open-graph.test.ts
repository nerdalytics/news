import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { build } from 'vite'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import en from '../src/i18n/en.json' with { type: 'json' }
import { required, requiredElement } from './required.ts'

const pages = new Map<string, Document>()

beforeAll(async () => {
	vi.stubEnv('GITHUB_REPOSITORY', 'nerdalytics/news')
	const result = await build({ logLevel: 'silent', build: { write: false } })
	for (const bundle of [result].flat()) {
		if (!('output' in bundle)) continue
		for (const asset of bundle.output) {
			if (asset.type !== 'asset' || !asset.fileName.endsWith('.html')) continue
			pages.set(asset.fileName, new DOMParser().parseFromString(String(asset.source), 'text/html'))
		}
	}
}, 60_000)

afterAll(() => vi.unstubAllEnvs())

it.each(['', 'welcome/', 'app/'])('publishes a static link preview for /news/%s', (route) => {
	const head = required(pages.get(`${route}index.html`)).head
	const property = (name: string) => {
		const tags = head.querySelectorAll<HTMLMetaElement>(`meta[property="og:${name}"]`)
		expect(tags, name).toHaveLength(1)
		return required(tags[0]).content
	}
	const reader = route === 'app/'
	const image = reader ? 'reader.png' : 'welcome.png'
	const base = 'https://nerdalytics.github.io/news/'
	expect(property('type')).toBe('website')
	expect(property('site_name')).toBe('TheNews')
	expect(property('url')).toBe(base + route)
	expect(property('locale')).toBe('en_US')
	expect(property('title')).toBe(reader ? en.welcome.openApp : en.welcome.title)
	expect(property('description')).toBe(reader ? en.share.readerDescription : en.welcome.intro)
	expect(property('image')).toBe(`${base}share/${image}`)
	expect(property('image:alt')).toContain(reader ? 'GitHub' : 'Hacker News')
	expect(property('image:type')).toBe('image/png')
	const png = readFileSync(`public/share/${image}`)
	expect(png.toString('ascii', 1, 4)).toBe('PNG')
	expect(Number(property('image:width'))).toBe(png.readUInt32BE(16))
	expect(Number(property('image:height'))).toBe(png.readUInt32BE(20))
})

it.each(['', 'welcome/', 'app/'])('restricts scripts on the built /news/%s page', (route) => {
	const head = required(pages.get(`${route}index.html`)).head
	const policy = requiredElement<HTMLMetaElement>(
		'meta[http-equiv="Content-Security-Policy"]',
		head
	)
	const sources = policy.content.split('; ').find((value) => value.startsWith('script-src'))
	const scripts = [...head.querySelectorAll('script:not([src])')]
	expect(scripts).toHaveLength(route === 'app/' ? 1 : 0)
	const hashes = scripts.map(
		(script) =>
			`'sha256-${createHash('sha256')
				.update(script.textContent ?? '')
				.digest('base64')}'`
	)
	expect(sources).toBe(["script-src 'self'", ...hashes].join(' '))
	expect(policy.compareDocumentPosition(requiredElement('script', head))).toBe(
		Node.DOCUMENT_POSITION_FOLLOWING
	)
	expect(head.querySelector<HTMLMetaElement>('meta[name=referrer]')?.content).toBe('no-referrer')
})
