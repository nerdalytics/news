import { afterEach, describe, expect, it, vi } from 'vitest'
import { getJson, getText, parseFeed } from '../scripts/hosted/lib.mjs'

describe('hosted feed parser', () => {
	const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
	<title>Example</title>
	<item>
		<title>First &amp; foremost</title>
		<link>https://example.com/first</link>
		<guid isPermaLink="false">abc</guid>
		<pubDate>Thu, 19 Nov 2026 10:00:00 +0000</pubDate>
		<description><![CDATA[<p>An <b>excerpt</b></p>]]></description>
	</item>
	<item><title>No link, so it is skipped</title></item>
</channel></rss>`

	const atom = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
	<title>Example</title>
	<entry>
		<title type="text">An Atom entry</title>
		<link rel="self" href="https://example.com/self"/>
		<link rel="alternate" href="https://example.com/atom"/>
		<id>tag:example.com,2026:1</id>
		<updated>2026-11-19T11:00:00Z</updated>
		<summary type="html">&lt;p&gt;Atom summary&lt;/p&gt;</summary>
	</entry>
</feed>`

	it('reads RSS items, decodes entities and strips the HTML excerpt', () => {
		expect(parseFeed(rss)).toEqual([
			{
				description: 'An excerpt',
				id: 'abc',
				time: Date.parse('2026-11-19T10:00:00Z'),
				title: 'First & foremost',
				url: 'https://example.com/first',
			},
		])
	})

	it('reads Atom entries, prefers the alternate link and decodes the summary', () => {
		expect(parseFeed(atom)).toEqual([
			{
				description: 'Atom summary',
				id: 'tag:example.com,2026:1',
				time: Date.parse('2026-11-19T11:00:00Z'),
				title: 'An Atom entry',
				url: 'https://example.com/atom',
			},
		])
	})

	it('returns nothing for a feed without entries', () => {
		expect(parseFeed('<rss><channel><title>Empty</title></channel></rss>')).toEqual([])
	})
})

describe('hosted feed charset', () => {
	afterEach(() => vi.unstubAllGlobals())

	const latin1 = (text: string): Uint8Array<ArrayBuffer> =>
		new Uint8Array([...text].map((char) => char.charCodeAt(0)))
	const rss = (declaration: string): string =>
		`${declaration}<rss><channel><item><title>Kopfhörer</title><link>https://example.com/a</link></item></channel></rss>`

	it('decodes using the HTTP charset instead of assuming UTF-8', async () => {
		vi.stubGlobal(
			'fetch',
			async () =>
				new Response(latin1(rss('<?xml version="1.0"?>')), {
					headers: { 'content-type': 'application/rss+xml; charset=ISO-8859-1' },
				})
		)
		expect(await getText('https://example.com/feed')).toContain('Kopfhörer')
	})

	it('falls back to the XML declaration when the header omits charset', async () => {
		vi.stubGlobal(
			'fetch',
			async () =>
				new Response(latin1(rss('<?xml version="1.0" encoding="ISO-8859-1"?>')), {
					headers: { 'content-type': 'application/rss+xml' },
				})
		)
		expect(await getText('https://example.com/feed')).toContain('Kopfhörer')
	})
})

describe('hosted source retries', () => {
	const url = 'https://example.com/feed'
	const failure = (status: number, value?: string) =>
		new Response('busy', { status, headers: value ? { 'Retry-After': value } : {} })

	afterEach(() => {
		vi.useRealTimers()
		vi.unstubAllGlobals()
	})

	it.each([
		[429, '2'],
		[503, 'Thu, 17 Dec 2026 08:00:02 GMT'],
		[403, '2'],
	] as const)('waits for Retry-After on HTTP %i', async (status, value) => {
		vi.useFakeTimers()
		vi.setSystemTime(new Date('2026-12-17T08:00:00Z'))
		const fetch = vi
			.fn()
			.mockResolvedValueOnce(failure(status, value))
			.mockResolvedValueOnce(new Response('ok'))
		vi.stubGlobal('fetch', fetch)
		const result = getText(url)
		await vi.advanceTimersByTimeAsync(1999)
		expect(fetch).toHaveBeenCalledTimes(1)
		await vi.advanceTimersByTimeAsync(1)
		expect(await result).toBe('ok')
		expect(fetch).toHaveBeenCalledTimes(2)
	})

	it.each([
		[403, undefined],
		[429, undefined],
		[429, '-1'],
		[429, '121'],
		[503, 'invalid'],
		[404, '1'],
	] as const)('stops on HTTP %i with Retry-After %s', async (status, value) => {
		const fetch = vi.fn().mockResolvedValue(failure(status, value))
		vi.stubGlobal('fetch', fetch)
		await expect(getText(url)).rejects.toThrow(`HTTP ${status}`)
		expect(fetch).toHaveBeenCalledTimes(1)
	})

	it('stops after one retry and preserves the query body', async () => {
		const fetch = vi
			.fn()
			.mockResolvedValueOnce(failure(429, '0'))
			.mockResolvedValueOnce(failure(503, '0'))
		vi.stubGlobal('fetch', fetch)
		const query = { method: 'POST', body: '{"query":"{ posts { id } }"}' }
		await expect(getJson(url, query)).rejects.toThrow('HTTP 503')
		expect(fetch).toHaveBeenCalledTimes(2)
		expect(fetch).toHaveBeenLastCalledWith(url, expect.objectContaining(query))
	})
})
