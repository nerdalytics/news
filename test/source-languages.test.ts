import { afterEach, describe, expect, it, vi } from 'vitest'
import { HOSTED_MAX_AGE_MS, isAvailable } from '../src/availability.ts'
import { wordpressSites } from '../src/sources/catalog/wordpress-sites.ts'
import { adapterFor, SOURCES, sourceById } from '../src/sources/index.ts'
import { LIMIT } from '../src/sources/types.ts'
import { parse } from '../src/sources/wordpress.ts'
import { parseSources, serializeSources } from '../src/storage/settings-codecs.ts'

afterEach(() => vi.unstubAllGlobals())

it.each(['unknown', 'constructor', 'toString'])('rejects unregistered adapter %s', (id) => {
	expect(() => adapterFor(id)).toThrow(`Unknown source: ${id}`)
})

it('preserves existing order and switches, and adds new sources disabled', () => {
	const previous = 'github.-golem.hn'
	const restored = parseSources(previous)
	expect(serializeSources(restored.slice(0, 3))).toBe(previous)
	expect(restored.slice(3).every((s) => !s.enabled)).toBe(true)
	expect(restored).toHaveLength(SOURCES.length)
	expect(serializeSources(parseSources(undefined)).length).toBeLessThan(4000)
})

it('shows ingenieur.de in German Science only while its hosted feed is current', async () => {
	const source = sourceById('ingenieur')
	if (!source) throw new Error('Missing ingenieur.de')
	expect(source).toMatchObject({ group: 'science', language: 'de', hosted: true, fetch: 'rss' })
	const item = { id: 'iss', title: 'Silvester auf der ISS', url: 'https://www.ingenieur.de/iss/' }
	const now = Date.now()
	const fetch = vi
		.fn()
		.mockResolvedValueOnce(Response.json({ generatedAt: now, items: [item] }))
		.mockResolvedValueOnce(Response.json({ generatedAt: now - HOSTED_MAX_AGE_MS, items: [item] }))
	vi.stubGlobal('fetch', fetch)
	const adapter = adapterFor(source.id)
	expect(await adapter.fetch({ priority: 'high' })).toEqual([item])
	expect(fetch).toHaveBeenCalledExactlyOnceWith(
		expect.stringContaining('/data-ingenieur/feed.json'),
		expect.objectContaining({ credentials: 'omit', priority: 'high' })
	)
	expect(isAvailable(source)).toBe(true)
	await expect(adapter.fetch({ priority: 'low' })).rejects.toThrow('too old')
	expect(isAvailable(source)).toBe(false)
})

it('requests only the required fields under each publication’s home path', async () => {
	const fetch = vi.fn(async () => Response.json([]))
	vi.stubGlobal('fetch', fetch)
	await Promise.all(wordpressSites.map(({ id }) => adapterFor(id).fetch({ priority: 'low' })))
	for (const [index, { id, home }] of wordpressSites.entries()) {
		const dates = id === 'graffica' ? 'date_gmt' : 'date_gmt,modified_gmt'
		expect(fetch).toHaveBeenNthCalledWith(
			index + 1,
			`${home}wp-json/wp/v2/posts?per_page=${LIMIT}&_fields=id,link,title,${dates},excerpt`,
			expect.objectContaining({ credentials: 'omit', priority: 'low' })
		)
	}
})

it.each([
	['fedditdach', 'lemmy.world', 'dach@feddit.org'],
	['jlaifrance', 'jlai.lu', 'france'],
	['lemmy', 'lemmy.world', 'technology'],
])('keeps %s discussions on the requested Lemmy instance', async (id, host, community) => {
	const fetch = vi.fn(async () =>
		Response.json({
			posts: [{ post: { id: 5, name: 'Story' }, counts: { comments: 4, score: 10 } }],
		})
	)
	vi.stubGlobal('fetch', fetch)
	const [item] = await adapterFor(id).fetch({ priority: 'high' })
	expect(fetch).toHaveBeenCalledWith(
		expect.stringContaining(`https://${host}/api/v3/post/list?community_name=${community}&`),
		expect.anything()
	)
	expect(item?.url).toBe(`https://${host}/post/5`)
	expect(item?.comments?.url).toBe(item?.url)
})

const feed = (entries: string) => `<feed xmlns="http://www.w3.org/2005/Atom">${entries}</feed>`
const request = (xml: string) => {
	const fetch = vi.fn(async () => new Response(xml))
	vi.stubGlobal('fetch', fetch)
	return fetch
}

it('reads ComputerBase news and reviews from the general feed and strips preview images', async () => {
	const fetch = request(
		feed(`<entry>
<title>Grafikkarten im Test</title>
<link rel="alternate" type="text/html" href="https://www.computerbase.de/test/42/"/>
<id>tag:computerbase.de,2026:artikel-42</id>
<published>2026-12-17T20:00:00+01:00</published>
<summary type="html"><![CDATA[<img src="https://pics.computerbase.de/42.jpg"><p>Fünf Modelle im Vergleich.</p>]]></summary>
</entry>`)
	)
	const items = await adapterFor('computerbase').fetch({ priority: 'low' })
	expect(fetch).toHaveBeenCalledExactlyOnceWith(
		'https://www.computerbase.de/rss/news.xml',
		expect.objectContaining({ credentials: 'omit', priority: 'low' })
	)
	expect(items).toEqual([
		{
			id: 'tag:computerbase.de,2026:artikel-42',
			title: 'Grafikkarten im Test',
			url: 'https://www.computerbase.de/test/42/',
			time: Date.UTC(2026, 11, 17, 19),
			description: 'Fünf Modelle im Vergleich.',
		},
	])
})

it.each([
	['computerbasetests', 'rss/artikel.xml'],
	['computerbasesmartphones', 'news/smartphones/index.atom'],
])('loads %s from its own Atom endpoint', async (id, path) => {
	const fetch = request(
		feed('<entry><title>Test</title><link href="https://www.computerbase.de/artikel/42/"/></entry>')
	)
	const items = await adapterFor(id).fetch({ priority: 'low' })
	expect(fetch).toHaveBeenCalledExactlyOnceWith(
		`https://www.computerbase.de/${path}`,
		expect.anything()
	)
	expect(items[0]?.title).toBe('Test')
})
it('keeps the first version of each download in feed order before applying the limit', async () => {
	const entry = (id: number, path: number) =>
		`<entry><id>release-${id}</id><title>Tool ${id}</title><link href="https://www.computerbase.de/downloads/${path}/"/></entry>`
	const fetch = request(
		feed(entry(42, 0) + Array.from({ length: LIMIT }, (_, i) => entry(i, i)).join(''))
	)
	const items = await adapterFor('computerbasedownloads').fetch({ priority: 'low' })
	expect(fetch).toHaveBeenCalledExactlyOnceWith(
		'https://www.computerbase.de/rss/downloads.xml',
		expect.anything()
	)
	expect(items).toHaveLength(LIMIT)
	expect(items[0]?.id).toBe('release-42')
	expect(new Set(items.map((item) => item.url)).size).toBe(LIMIT)
})

it('fetches the heise online main feed directly and reads German Atom headlines and summaries', async () => {
	const fetch = request(
		feed(`<entry>
				<id>http://heise.de/-42</id>
				<title type="html"><![CDATA[<b>Chips</b> &amp; Geräte]]></title>
				<link rel="enclosure" href="https://www.heise.de/bild.jpg"/>
				<link href="https://www.heise.de/news/42"/>
				<published>2026-12-15T15:00:00+01:00</published>
				<updated>2026-12-15T16:00:00+01:00</updated>
				<summary type="html"><![CDATA[Ein <em>Überblick</em> für 2027.]]></summary>
			</entry>`)
	)
	const items = await adapterFor('heiseonline').fetch({ priority: 'high' })
	expect(fetch).toHaveBeenCalledWith(
		'https://www.heise.de/rss/heise-atom.xml',
		expect.objectContaining({ credentials: 'omit', priority: 'high' })
	)
	expect(items).toEqual([
		{
			id: 'http://heise.de/-42',
			title: 'Chips & Geräte',
			url: 'https://www.heise.de/news/42',
			time: Date.UTC(2026, 11, 15, 14),
			modifiedAt: Date.UTC(2026, 11, 15, 15),
			description: 'Ein Überblick für 2027.',
		},
	])
})

it('keeps adjacent paragraphs separate and falls back to the update time', async () => {
	request(
		feed(`<entry>
				<title>Neues aus der IT</title>
				<link href="https://www.heise.de/news/43"/>
				<updated>2026-12-15T16:00:00+01:00</updated>
				<summary type="html"><![CDATA[<p>Teil eins.</p><p>Teil zwei.</p>]]></summary>
			</entry>`)
	)
	const [item] = await adapterFor('heiseonline').fetch({ priority: 'low' })
	expect(item?.description).toBe('Teil eins. Teil zwei.')
	expect(item?.time).toBe(Date.UTC(2026, 11, 15, 15))
})

it('skips unsafe, incomplete and repeated entries before applying the limit', async () => {
	const entry = (id: number) =>
		`<entry><title>News ${id}</title><link rel="alternate" href="https://www.heise.de/${id}"/></entry>`
	request(
		feed(
			`<entry><title>Invalid</title><link href="javascript:void(0)"/></entry>
				<entry><link href="https://www.heise.de/empty"/></entry>${entry(0)}` +
				Array.from({ length: LIMIT + 1 }, (_, i) => entry(i)).join('')
		)
	)
	const items = await adapterFor('heiseonline').fetch({ priority: 'low' })
	expect(items.map((item) => item.id)).toEqual(
		Array.from({ length: LIMIT }, (_, i) => `https://www.heise.de/${i}`)
	)
})

it('rejects a broken feed', async () => {
	request('<feed><entry></feed>')
	await expect(adapterFor('heiseonline').fetch({ priority: 'low' })).rejects.toThrow()
})

describe('WordPress posts', () => {
	const post = {
		id: 42,
		link: 'https://example.net/post',
		title: { rendered: 'L&rsquo;école &#8211; Straße &amp; España' },
		excerpt: { rendered: '<p>La <em>niña</em>   lee&hellip;</p>' },
		date_gmt: '2026-10-12T10:16:00',
	}

	it('renders plain text, keeps accents and interprets GMT times as UTC', () => {
		expect(parse([post])).toEqual([
			{
				id: '42',
				url: post.link,
				title: 'L’école – Straße & España',
				description: 'La niña lee…',
				time: Date.UTC(2026, 9, 12, 10, 16),
			},
		])
	})

	it('ignores malformed posts, unsafe links, duplicates and invalid dates', () => {
		expect(() => parse({ code: 'error' })).toThrow()
		const simple = { link: post.link, title: { rendered: 'Article' }, date_gmt: 'invalid' }
		expect(
			parse([
				null,
				{},
				{ ...post, link: 'javascript:void(0)' },
				{ ...post, title: {} },
				simple,
				post,
			])
		).toEqual([{ id: post.link, url: post.link, title: 'Article' }])
		const posts = Array.from({ length: LIMIT + 2 }, (_, i) => ({
			...post,
			id: i,
			link: post.link + i,
		}))
		expect(parse(posts)).toHaveLength(LIMIT)
	})
})

it('chooses the latest published download for a shared URL before applying the limit', async () => {
	const entry = (
		id: number,
		day: number,
		path: number
	) => `<entry><id>download-${id}</id><title>Release ${id}</title>
 <link href="https://www.computerbase.de/downloads/${path}/"/>
 <published>2026-12-${day}T08:00:00Z</published><updated>2026-12-22T00:00:00Z</updated></entry>`
	const entries = Array.from({ length: LIMIT }, (_, i) => entry(i, 10, i)).join('')
	vi.stubGlobal(
		'fetch',
		vi.fn(async () => new Response(`<feed>${entries}${entry(42, 15, 0)}</feed>`))
	)
	const result = await adapterFor('computerbasedownloads').fetch({ priority: 'low' })
	expect(result).toHaveLength(LIMIT)
	expect(result[0]?.id).toBe('download-42')
	expect(result.at(-1)?.id).toBe('download-19')
	expect(result.some((item) => item.id === 'download-0')).toBe(false)
})
