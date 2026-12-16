import { readFileSync } from 'node:fs'
import { build } from 'vite'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import en from '../src/i18n/en.json' with { type: 'json' }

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
})

afterAll(() => vi.unstubAllEnvs())

it.each(['', 'welcome/', 'app/'])('publishes a static link preview for /news/%s', (route) => {
	const head = pages.get(`${route}index.html`)!.head
	const property = (name: string) => {
		const tags = head.querySelectorAll<HTMLMetaElement>(`meta[property="og:${name}"]`)
		expect(tags, name).toHaveLength(1)
		return tags[0]!.content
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
