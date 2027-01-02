import { describe, expect, it, vi } from 'vitest'
import { assess, suggestion } from '../scripts/suggestions/assess.mjs'
import { endpoint, inspectUrl, publicAddress } from '../scripts/suggestions/public.mjs'

const issue = (site: string, notes = '', feed = '_No response_') => `### Website URL

${site}

### Publication language

Deutsch

### RSS, Atom or API URL

${feed}

### Why do you recommend this source?

${notes}`

const atom = `<feed xmlns="http://www.w3.org/2005/Atom">${Array.from({ length: 5 }, (_, i) => `<entry><title>Article ${i}</title><link href="https://example.org/${i}"/><updated>2026-12-16T12:00:00Z</updated></entry>`).join('')}</feed>`
function serve(routes: Record<string, string>) {
	return vi.fn((href: string) => {
		const body = routes[href]
		if (!body) throw new Error('Offline')
		return {
			href,
			body,
			status: 200,
			cors: href.endsWith('.xml'),
			type: body.startsWith('<html') ? 'text/html' : 'application/xml',
		}
	})
}

describe('source suggestions', () => {
	it.each(['', 'Źródła', 'Hier entlang', 'リンク'])(
		'follows directory links regardless of prose (%s)',
		async (words) => {
			const read = serve({
				'https://computerbase.de/':
					'<html><link type="application/atom+xml" href="/rss/news.xml"><a href="https://www.computerbase.de/feeds/">...</a></html>',
				'https://www.computerbase.de/feeds/':
					'<html><a href="/rss/artikel.xml">A</a><a href="/forum/index.rss">B</a><a href="/rss/artikel.xml">C</a></html>',
				'https://computerbase.de/rss/news.xml': atom,
				'https://www.computerbase.de/rss/artikel.xml': atom,
				'https://www.computerbase.de/forum/index.rss':
					'<rss><channel><item><title>A</title><link>https://example.org/1</link></item></channel></rss>',
			})
			const report = await assess(
				issue(
					'computerbase.de',
					`[${words}](https://www.computerbase.de/feeds/). https://other.example.org/`
				),
				[{ id: 'existing', home: 'https://www.computerbase.de/' }],
				read
			)
			expect(read).toHaveBeenCalledTimes(5)
			expect(report).toContain('Catalog domain matches — existing')
			expect(report).toContain('Atom | Pass | 5/5 | 0 | 5 | 2026-12-16 | Browser')
			expect(report).toContain('RSS | Review | 1/1')
			expect(report).not.toContain('invalid feed')
			expect(report).toContain('Multiple endpoints')
		}
	)
	it('discovers the alternate on #56 without a description', async () => {
		const read = serve({
			'https://huggingnews.com/':
				'<html><link rel="alternate" type="application/atom+xml" href="/feed.xml"></html>',
			'https://huggingnews.com/feed.xml': atom,
		})
		expect(await assess(issue('https://huggingnews.com/'), [], read)).toContain(
			'feed.xml> | HTTP 200 | Atom | Pass'
		)
	})
})

describe('submission validation', () => {
	it('reports repeated links and continues when a site fails', async () => {
		const url = 'https://other.example.org/api?token=hidden'
		const item = { title: 'News', url: 'https://example.org/news' }
		const result = await assess(
			issue('example.org', '', url),
			[],
			serve({ [url]: JSON.stringify([item, item, {}]) })
		)
		expect(result).toContain('Unavailable or blocked')
		expect(result).toContain('JSON | Review | 1/3 | 1')
		expect(result).not.toContain('hidden')
	})
	it('limits the number of submitted links', () => {
		expect(
			suggestion(
				issue(
					'example.org',
					Array.from({ length: 30 }, (_, i) => `https://example.org/${i}`).join(' ')
				)
			).pages.size
		).toBe(5)
	})
})

describe('public requests', () => {
	it.each([
		'https://user@example.org',
		'http://example.org',
		'https://example.org:8080',
		'https://[::1]/',
		'https://0x7f000001/',
	])('rejects %s', (url) => expect(endpoint(url)).toBeUndefined())
	it.each(['10.0.0.1', '169.254.169.254', '127.0.0.1', '::1', '192.168.1.1', '168.63.129.16'])(
		'blocks %s',
		(ip) => expect(publicAddress(ip)).toBe(false)
	)
	it('checks DNS again on redirects and pins the initial address', async () => {
		const lookup = vi.fn().mockResolvedValueOnce(['1.1.1.1']).mockResolvedValueOnce(['127.0.0.1'])
		const get = vi.fn().mockResolvedValue({ status: 302, headers: { location: '/next' } })
		await expect(inspectUrl('https://example.org/', lookup, get)).rejects.toThrow('Blocked address')
		expect(get).toHaveBeenCalledExactlyOnceWith('example.org', '1.1.1.1', '/')
	})
})
