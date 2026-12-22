import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { stderr } from 'node:process'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
	decodeXml,
	getJson,
	getText,
	parseFeed,
	validate,
	writeFeed,
} from '../scripts/hosted/lib.mjs'

describe('hosted feed parser', () => {
	const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
	<title>Example</title>
	<item xml:lang="en">
		<title>First &amp; foremost</title>
		<link>https://example.com/first</link>
		<guid isPermaLink="false"> abc </guid>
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
		<link type="text/html" rel="alternate" title="Article" href="https://example.com/atom"/>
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

	it('skips incomplete entries and selects the alternate link regardless of attribute order', () => {
		const xml = `<feed><title>Feed</title><link href="https://example.org/feed"/>
			<entry><link href="https://example.org/no-title"/></entry>
			<entry><title>Missing URL</title></entry>
			<entry xml:lang="en"><title>One</title>
				<link href="https://example.org/self" rel="self"/>
				<link type="text/html" href="https://example.org/story" title="Article" rel="alternate"/>
				<published>2026-12-01</published><updated>2026-12-02</updated>
				<content><![CDATA[<em>More</em><strong>news</strong>]]></content>
			</entry><entry><title>Two</title><link type="text/html" href="https://example.org/b"/></entry>
		</feed>`
		const url = 'https://example.org/story'
		expect(parseFeed(xml)).toEqual([
			{
				title: 'One',
				id: url,
				url,
				time: Date.parse('2026-12-01'),
				modifiedAt: Date.parse('2026-12-02'),
				description: 'More news',
			},
			{ title: 'Two', id: 'https://example.org/b', url: 'https://example.org/b' },
		])
	})

	it('decodes decimal and hexadecimal characters without corrupting unknown entities', () => {
		expect(decodeXml('&quot;A&apos;s &amp; &#65; &#x1F600;&quot;')).toBe('"A\'s & A 😀"')
		expect(decodeXml('&#0;&#x110000;&missing;')).toBe('&#0;&#x110000;&missing;')
		expect(decodeXml('&#1;&#x10ffff;')).toBe(String.fromCodePoint(1, 0x10ffff))
	})
})

describe('published feeds', () => {
	const items = Array.from({ length: 21 }, (_, i) => ({
		title: String(i),
		url: `https://example.org/${i}`,
	}))
	const unusable = [
		null,
		{ title: 12, url: 'https://example.org' },
		{ title: ' ', url: 'https://example.org' },
		{ title: 'bad', url: '/relative' },
	]

	it('counts usable articles before applying the minimum of five and maximum of twenty', () => {
		expect(() => validate([...unusable, ...items.slice(0, 4)])).toThrow(
			'Only 4 usable entries, expected at least 5'
		)
		expect(validate([...unusable, ...items.slice(0, 5)])).toEqual(items.slice(0, 5))
		expect(validate([...unusable, ...items])).toEqual(items.slice(0, 20))
	})

	it('keeps the previous feed intact if its replacement fails validation', async () => {
		const dir = await mkdtemp(join(tmpdir(), 'news-'))
		const file = join(dir, 'feeds', 'example', 'feed.json')
		try {
			const before = Date.now()
			const feed = await writeFeed(file, 'example', items)
			expect(feed.generatedAt).toBeGreaterThanOrEqual(before)
			expect(feed.generatedAt).toBeLessThanOrEqual(Date.now())
			await expect(writeFeed(file, 'example', [])).rejects.toThrow('Only 0 usable entries')
			expect(JSON.parse(await readFile(file, 'utf8'))).toEqual({
				source: 'example',
				items: items.slice(0, 20),
				generatedAt: feed.generatedAt,
			})
		} finally {
			await rm(dir, { recursive: true, force: true })
		}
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

	it('defaults to UTF-8 for unlabelled responses and ignores declarations in the body', async () => {
		const article = 'Kopfhörer '.repeat(30)
		const body = `${article}<?xml encoding="ISO-8859-1"?>`
		vi.stubGlobal('fetch', async () => new Response(new TextEncoder().encode(body)))
		expect(await getText('https://example.com/feed')).toBe(body)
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
	const captureRetry = () => vi.spyOn(stderr, 'write').mockReturnValue(true)
	const failure = (status: number, value?: string) =>
		new Response('busy', { status, headers: value ? { 'Retry-After': value } : {} })

	afterEach(() => {
		vi.useRealTimers()
		vi.unstubAllEnvs()
		vi.restoreAllMocks()
		vi.unstubAllGlobals()
	})

	it.each([
		[429, '2'],
		[503, 'Thu, 17 Dec 2026 08:00:02 GMT'],
		[403, '2'],
	] as const)('waits for Retry-After on HTTP %i', async (status, value) => {
		vi.useFakeTimers()
		vi.setSystemTime(new Date('2026-12-17T08:00:00Z'))
		const warn = captureRetry()
		const fetch = vi
			.fn()
			.mockResolvedValueOnce(failure(status, value))
			.mockResolvedValueOnce(new Response('ok'))
		vi.stubGlobal('fetch', fetch)
		const result = getText(url)
		await vi.advanceTimersByTimeAsync(1999)
		expect(warn).toHaveBeenCalledExactlyOnceWith(
			expect.stringContaining(`example.com answered HTTP ${status}, retrying once after 2000 ms`)
		)
		expect(fetch).toHaveBeenCalledTimes(1)
		await vi.advanceTimersByTimeAsync(1)
		expect(await result).toBe('ok')
		expect(fetch).toHaveBeenCalledTimes(2)
	})

	it.each([
		[403, undefined],
		[429, undefined],
		[429, '-1'],
		[429, '1.5'],
		[429, '121'],
		[503, 'invalid'],
		[404, '1'],
	] as const)('stops on HTTP %i with Retry-After %s', async (status, value) => {
		const fetch = vi.fn().mockResolvedValue(failure(status, value))
		vi.stubGlobal('fetch', fetch)
		await expect(getText(url)).rejects.toThrow(`HTTP ${status}`)
		expect(fetch).toHaveBeenCalledTimes(1)
	})

	it('shares the time spent waiting across both Smol Launch requests', async () => {
		const warn = captureRetry()
		const { default: load } = await import('../scripts/hosted/sources/smollaunch.mjs')
		vi.useFakeTimers()
		vi.stubEnv('HOSTED_FETCH_DEADLINE_MS', String(Date.now() + 240_000))
		const fetch = vi
			.fn()
			.mockResolvedValueOnce(failure(429, '120'))
			.mockResolvedValueOnce(
				Response.json({ launch_periods: [{ status: 'active', slug: 'today' }] })
			)
			.mockResolvedValueOnce(failure(503, '110'))
		vi.stubGlobal('fetch', fetch)
		const result = expect(load()).rejects.toThrow('retry budget')
		await vi.advanceTimersByTimeAsync(120_000)
		await result
		expect(fetch).toHaveBeenCalledTimes(3)
		expect(warn).toHaveBeenCalledExactlyOnceWith(
			'smollaunch.com answered HTTP 429, retrying once after 120000 ms\n'
		)
	})

	it('allows exactly enough time for the wait and a full retry with a fresh signal', async () => {
		const warn = captureRetry()
		vi.useFakeTimers()
		vi.stubEnv('HOSTED_FETCH_DEADLINE_MS', String(Date.now() + 22_000))
		vi.stubEnv('GITHUB_REPOSITORY', 'nerdalytics/news')
		const fetch = vi
			.fn()
			.mockResolvedValueOnce(failure(429, '2'))
			.mockResolvedValueOnce(new Response('done'))
		vi.stubGlobal('fetch', fetch)
		const pending = getText(url)
		await vi.advanceTimersByTimeAsync(2000)
		await expect(pending).resolves.toBe('done')
		expect(fetch.mock.calls[1]?.[1].signal).not.toBe(fetch.mock.calls[0]?.[1].signal)
		expect(fetch.mock.calls[1]?.[1].headers['User-Agent']).toBe(
			'feed-fetcher (+https://github.com/nerdalytics/news)'
		)
		expect(warn).toHaveBeenCalledExactlyOnceWith(
			'example.com answered HTTP 429, retrying once after 2000 ms\n'
		)
	})

	it('stops at the deadline even when it coincides exactly with the clock', async () => {
		vi.useFakeTimers()
		vi.stubEnv('HOSTED_FETCH_DEADLINE_MS', String(Date.now()))
		const fetch = vi.fn().mockResolvedValue(new Response('late'))
		vi.stubGlobal('fetch', fetch)
		await expect(getText(url)).rejects.toThrow('deadline')
		expect(fetch).not.toHaveBeenCalled()
	})

	it('shortens the request timeout to the remaining workflow budget', async () => {
		vi.useFakeTimers()
		vi.stubEnv('HOSTED_FETCH_DEADLINE_MS', String(Date.now() + 3500))
		const timeout = vi.spyOn(AbortSignal, 'timeout')
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('ok')))
		await expect(getText(url)).resolves.toBe('ok')
		expect(timeout).toHaveBeenCalledWith(3500)
	})

	it.each(['0', 'invalid'])(
		'rejects expired or invalid deadline %s before fetching',
		async (deadline) => {
			vi.stubEnv('HOSTED_FETCH_DEADLINE_MS', deadline)
			const fetch = vi.fn()
			vi.stubGlobal('fetch', fetch)
			await expect(getText(url)).rejects.toThrow('deadline')
			expect(fetch).not.toHaveBeenCalled()
		}
	)

	it('handles empty error bodies on both attempts and keeps the final status', async () => {
		const warn = captureRetry()
		vi.stubEnv('GITHUB_REPOSITORY', undefined)
		const fetch = vi
			.fn()
			.mockResolvedValueOnce(new Response(null, { status: 429, headers: { 'retry-after': '0' } }))
			.mockResolvedValueOnce(new Response(null, { status: 503 }))
		vi.stubGlobal('fetch', fetch)
		await expect(getText(url)).rejects.toThrow('HTTP 503 after retry')
		expect(fetch.mock.calls[0]?.[1].headers['User-Agent']).toBe('feed-fetcher')
		expect(warn).toHaveBeenCalledExactlyOnceWith(
			'example.com answered HTTP 429, retrying once after 0 ms\n'
		)
	})

	it('stops after one retry and preserves the query body', async () => {
		const warn = captureRetry()
		const fetch = vi
			.fn()
			.mockResolvedValueOnce(failure(429, '0'))
			.mockResolvedValueOnce(failure(503, '0'))
		vi.stubGlobal('fetch', fetch)
		const query = { method: 'POST', body: '{"query":"{ posts { id } }"}' }
		await expect(getJson(url, query)).rejects.toThrow('HTTP 503')
		expect(fetch).toHaveBeenCalledTimes(2)
		expect(fetch).toHaveBeenLastCalledWith(url, expect.objectContaining(query))
		expect(warn).toHaveBeenCalledExactlyOnceWith(
			'example.com answered HTTP 429, retrying once after 0 ms\n'
		)
	})
})

it('reads the RSS publication date separately from a namespaced Atom revision', () => {
	const [item] = parseFeed(`<rss><channel><item><title>A</title><link>https://example.org/a</link>
	<pubDate>Mon, 21 Dec 2026 18:20:37 GMT</pubDate>
	<atom:updated>2026-12-22T18:20:38.625Z</atom:updated></item></channel></rss>`)
	expect(item).toMatchObject({
		time: Date.UTC(2026, 11, 21, 18, 20, 37),
		modifiedAt: Date.UTC(2026, 11, 22, 18, 20, 38, 625),
	})
})

it('preserves the original publication when a feed supplies an earlier revision or none', () => {
	const story = (dates: string) =>
		parseFeed(
			`<feed><entry><title>News</title><link href="https://example.org/a"/>${dates}</entry></feed>`
		)[0]
	const published = '<published>2026-12-10</published>'
	const time = Date.parse('2026-12-10')
	expect(story(`${published}<updated>2026-12-05</updated>`)).toMatchObject({
		time,
		modifiedAt: time,
	})
	expect(story(`${published}<updated>invalid</updated>`)).not.toHaveProperty('modifiedAt')
	expect(story('<updated>2026-12-08</updated>')).not.toHaveProperty('modifiedAt')
	expect(story(published)).toMatchObject({ time })
	expect(story('')).not.toHaveProperty('time')
})
