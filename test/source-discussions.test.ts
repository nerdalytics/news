import { describe, expect, it } from 'vitest'
import {
	frontPageUrl,
	searchUrl as hackerNewsSearchUrl,
	parseFrontPage,
	parse as parseHackerNews,
} from '../src/sources/hackernews.ts'
import { parse as parseLemmy } from '../src/sources/lemmy.ts'
import { parse as parseMastodon } from '../src/sources/mastodon.ts'
import { parse as parseStackOverflow } from '../src/sources/stackoverflow.ts'
import { LIMIT } from '../src/sources/types.ts'

const hits = [
	{
		created_at_i: 1_794_691_344,
		num_comments: 45,
		objectID: '102',
		points: 70,
		title: 'Second on the front page',
		url: 'https://example.com/second',
	},
	{ num_comments: 3, objectID: '101', points: 12, title: 'Ask HN: First?', url: null },
	{ objectID: '104', points: 1, title: 'Unsafe link', url: 'javascript:alert(1)' },
]

describe('Hacker News / Show HN', () => {
	it('restores front page order and skips ids the index does not know', () => {
		const items = parseHackerNews([101, 102, 103, 104], { hits })
		expect(items.map((item) => item.id)).toEqual(['101', '102', '104'])
	})

	it('maps points, comments, time and the discussion link', () => {
		const [, second] = parseHackerNews([101, 102], { hits })
		expect(second).toEqual({
			comments: {
				count: 45,
				label: 'comment',
				url: 'https://news.ycombinator.com/item?id=102',
			},
			id: '102',
			score: { label: 'point', value: 70 },
			time: 1_794_691_344_000,
			title: 'Second on the front page',
			url: 'https://example.com/second',
		})
	})

	it('links text posts and unsafe URLs to the discussion', () => {
		const items = parseHackerNews([101, 104], { hits })
		expect(items[0]?.url).toBe('https://news.ycombinator.com/item?id=101')
		expect(items[1]?.url).toBe('https://news.ycombinator.com/item?id=104')
	})

	it('never returns more than the limit', () => {
		const ids = Array.from({ length: 30 }, (_, index) => index + 1)
		const many = ids.map((id) => ({ objectID: String(id), title: `Story ${id}` }))
		expect(parseHackerNews(ids, { hits: many })).toHaveLength(LIMIT)
	})

	it('can look up specific stories in one batched search', () => {
		const url = new URL(hackerNewsSearchUrl([7, 8]))
		expect(url.origin + url.pathname).toBe('https://hn.algolia.com/api/v1/search')
		expect(url.searchParams.get('tags')).toBe('(story,poll),(story_7,story_8)')
		expect(url.searchParams.get('hitsPerPage')).toBe('2')
	})

	it('reads the front page straight from the search API', () => {
		const url = new URL(frontPageUrl())
		expect(url.origin + url.pathname).toBe('https://hn.algolia.com/api/v1/search')
		expect(url.searchParams.get('tags')).toBe('front_page')
		expect(url.searchParams.get('hitsPerPage')).toBe('30')
	})

	it('maps front page hits in API order and links text posts to the discussion', () => {
		const items = parseFrontPage({ hits })
		expect(items.map((item) => item.id)).toEqual(['102', '101', '104'])
		expect(items[1]?.url).toBe('https://news.ycombinator.com/item?id=101')
		expect(items[2]?.url).toBe('https://news.ycombinator.com/item?id=104')
	})
})

describe('Lemmy', () => {
	const post = (id: number, extra: Record<string, unknown> = {}) => ({
		counts: { comments: id, score: id * 10 },
		post: {
			id,
			name: `Post ${id}`,
			published: '2026-11-15T21:06:01.120744Z',
			url: `https://example.com/${id}`,
			...extra,
		},
	})

	it('filters pinned, removed, deleted and NSFW posts', () => {
		const items = parseLemmy({
			posts: [
				post(1, { featured_community: true }),
				post(2, { nsfw: true }),
				post(3, { removed: true }),
				post(4, { deleted: true }),
				post(5),
			],
		})
		expect(items.map((item) => item.id)).toEqual(['5'])
	})

	it('keeps only the first of several cross-posts of one link', () => {
		const items = parseLemmy({
			posts: [post(1), post(2, { url: 'https://example.com/1' }), post(3)],
		})
		expect(items.map((item) => item.id)).toEqual(['1', '3'])
	})

	it('links comments to the post on the instance, also for posts without a link', () => {
		const [item] = parseLemmy({ posts: [post(7, { url: null })] })
		expect(item?.url).toBe('https://lemmy.world/post/7')
		expect(item?.comments?.url).toBe('https://lemmy.world/post/7')
		expect(item?.comments?.count).toBe(7)
	})
})

describe('Stack Overflow', () => {
	it('decodes titles and exposes answers as the discussion', () => {
		const [item] = parseStackOverflow({
			items: [
				{
					answer_count: 1,
					creation_date: 1_794_776_038,
					link: 'https://stackoverflow.com/questions/1/why',
					question_id: 1,
					score: 23,
					tags: ['python', 'list'],
					title: 'Why does &quot;+=&quot; differ from `a = a + b`?',
				},
			],
		})
		expect(item?.title).toBe('Why does "+=" differ from `a = a + b`?')
		expect(item?.comments).toEqual({
			count: 1,
			label: 'answer',
			url: 'https://stackoverflow.com/questions/1/why#answers',
		})
		expect(item?.tag).toBe('python')
		expect(item?.time).toBe(1_794_776_038_000)
	})
})

describe('Mastodon', () => {
	it('sums the uses of the two most recent days', () => {
		const [item] = parseMastodon([
			{
				description: 'Summary',
				history: [
					{ accounts: '119', day: '1794700800', uses: '122' },
					{ accounts: '698', day: '1794614400', uses: '820' },
					{ accounts: '1', day: '1794528000', uses: '1' },
				],
				provider_name: 'Example News',
				published_at: null,
				title: 'A trending link',
				url: 'https://example.com/story',
			},
		])
		expect(item?.score).toEqual({ label: 'share', value: 942 })
		expect(item?.tag).toBe('Example News')
		expect(item?.time).toBeUndefined()
	})

	it('skips entries without a usable URL', () => {
		expect(parseMastodon([{ title: 'x', url: 'ftp://example.com' }])).toEqual([])
	})
})
