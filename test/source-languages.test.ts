import { afterEach, describe, expect, it, vi } from 'vitest'
import { parseSources, serializeSources } from '../src/settings'
import { adapterFor, SOURCES } from '../src/sources/index'
import { PUBLICATIONS } from '../src/sources/publications'
import { GROUPS, LANGUAGES, LIMIT } from '../src/sources/types'
import { parse } from '../src/sources/wordpress'

afterEach(() => vi.unstubAllGlobals())

describe('source languages', () => {
	it('offers a direct API in German, French and Spanish for each category', () => {
		for (const { id } of GROUPS) {
			const languages = SOURCES.filter((s) => s.group === id && !s.hosted).map((s) => s.language)
			expect(languages, id).toEqual(expect.arrayContaining(['de', 'fr', 'es']))
		}
		for (const source of SOURCES) expect(LANGUAGES[source.language], source.id).toBeTruthy()
	})

	it('preserves existing order and switches, and adds new sources disabled', () => {
		const previous = 'github.-golem.hn'
		const restored = parseSources(previous)
		expect(serializeSources(restored.slice(0, 3))).toBe(previous)
		expect(restored.slice(3).every((s) => !s.enabled)).toBe(true)
		expect(restored).toHaveLength(SOURCES.length)
		expect(serializeSources(parseSources(undefined)).length).toBeLessThan(4000)
	})

	it('requests only the required fields under each publication’s home path', async () => {
		const fetch = vi.fn(async () => Response.json([]))
		vi.stubGlobal('fetch', fetch)
		for (const { id, home } of PUBLICATIONS) {
			await adapterFor(id).fetch({ priority: 'low' })
			expect(fetch).toHaveBeenLastCalledWith(
				`${home}wp-json/wp/v2/posts?per_page=${LIMIT}&_fields=id,link,title,date_gmt,excerpt`,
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
