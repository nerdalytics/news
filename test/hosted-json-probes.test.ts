import { afterEach, describe, expect, it, vi } from 'vitest'

afterEach(() => {
	vi.unstubAllGlobals()
})

function stubJson(payload: unknown) {
	const fetchMock = vi.fn(async (_url: string, _init: { headers?: Record<string, string> }) => ({
		ok: true,
		json: async () => payload,
	}))
	vi.stubGlobal('fetch', fetchMock)
	return fetchMock
}

async function load(id: string) {
	const { default: fetchItems } = await import(`../scripts/hosted/sources/${id}.mjs`)
	return fetchItems()
}

describe('hosted JSON probes', () => {
	it('ghadvisories maps GitHub global advisories', async () => {
		const fetchMock = stubJson([
			{
				ghsa_id: 'GHSA-1',
				summary: 'A flaw',
				html_url: 'https://github.com/advisories/GHSA-1',
				published_at: '2026-11-20T00:00:00Z',
				severity: 'high',
			},
		])
		const items = await load('ghadvisories')
		const call = fetchMock.mock.calls[0]
		expect(call?.[0]).toBe('https://api.github.com/advisories?per_page=20')
		expect(call?.[1]?.headers).toMatchObject({ Accept: 'application/json' })
		expect(items).toEqual([
			{
				id: 'GHSA-1',
				title: 'A flaw',
				url: 'https://github.com/advisories/GHSA-1',
				time: Date.parse('2026-11-20T00:00:00Z'),
				tag: 'high',
			},
		])
	})

	it('cisakev sorts the catalog newest first and links each CVE', async () => {
		stubJson({
			vulnerabilities: [
				{
					cveID: 'CVE-2026-1',
					vulnerabilityName: 'Old',
					dateAdded: '2026-11-01',
					shortDescription: 'old desc',
				},
				{
					cveID: 'CVE-2026-2',
					vulnerabilityName: 'New',
					dateAdded: '2026-11-20',
					shortDescription: 'new desc',
				},
			],
		})
		const items = await load('cisakev')
		expect(items.map((item: { id: string }) => item.id)).toEqual(['CVE-2026-2', 'CVE-2026-1'])
		expect(items[0]).toEqual({
			id: 'CVE-2026-2',
			title: 'CVE-2026-2: New',
			url: 'https://nvd.nist.gov/vuln/detail/CVE-2026-2',
			time: Date.parse('2026-11-20'),
			description: 'new desc',
		})
	})

	it('hibp sorts breaches newest first', async () => {
		stubJson([
			{ Name: 'Old', Title: 'Old Site', AddedDate: '2026-11-01T00:00:00Z' },
			{ Name: 'New', Title: 'New Site', AddedDate: '2026-11-20T00:00:00Z' },
		])
		const items = await load('hibp')
		expect(items.map((item: { id: string }) => item.id)).toEqual(['New', 'Old'])
		expect(items[0]).toEqual({
			id: 'New',
			title: 'New Site breach',
			url: 'https://haveibeenpwned.com/PwnedWebsites#New',
			time: Date.parse('2026-11-20T00:00:00Z'),
		})
	})

	it('hn maps the Algolia front page and links text posts to the discussion', async () => {
		const fetchMock = stubJson({
			hits: [
				{
					objectID: '102',
					title: 'A story',
					url: 'https://example.com/a',
					points: 70,
					num_comments: 45,
					created_at_i: 1_794_691_344,
				},
				{ objectID: '101', title: 'Ask HN: First?', url: null, points: 12, num_comments: 3 },
			],
		})
		const items = await load('hn')
		const call = fetchMock.mock.calls[0]
		expect(call?.[0]).toBe(
			'https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=30&attributesToRetrieve=title,url,points,num_comments,created_at_i'
		)
		expect(call?.[1]?.headers).toMatchObject({ Accept: 'application/json' })
		expect(items[0]).toEqual({
			id: '102',
			title: 'A story',
			url: 'https://example.com/a',
			comments: { count: 45, label: 'comment', url: 'https://news.ycombinator.com/item?id=102' },
			score: { label: 'point', value: 70 },
			time: 1_794_691_344_000,
		})
		expect(items[1]?.url).toBe('https://news.ycombinator.com/item?id=101')
	})

	it('lemmy filters moderated posts and links comments to the instance', async () => {
		const fetchMock = stubJson({
			posts: [
				{
					post: { id: 7, name: 'Post 7', url: null, published: '2026-11-15T21:06:01.120744Z' },
					counts: { comments: 7, score: 70 },
				},
				{
					post: { id: 8, name: 'NSFW', nsfw: true, url: 'https://example.com/8' },
					counts: { comments: 0, score: 0 },
				},
			],
		})
		const items = await load('lemmy')
		expect(fetchMock.mock.calls[0]?.[0]).toBe(
			'https://lemmy.world/api/v3/post/list?community_name=technology&sort=Hot&limit=30'
		)
		expect(items).toEqual([
			{
				id: '7',
				title: 'Post 7',
				url: 'https://lemmy.world/post/7',
				comments: { count: 7, label: 'comment', url: 'https://lemmy.world/post/7' },
				score: { label: 'point', value: 70 },
				time: Date.parse('2026-11-15T21:06:01.120744Z'),
			},
		])
	})

	it('piefed filters sticky posts and maps score and comments', async () => {
		const fetchMock = stubJson({
			posts: [
				{
					post: {
						id: 2_654_232,
						title: 'A link',
						url: 'https://example.com/a',
						published: '2026-11-28T16:40:21.960577Z',
					},
					counts: { comments: 32, score: 332 },
				},
				{
					post: { id: 9, title: 'Sticky', sticky: true, url: 'https://example.com/s' },
					counts: { comments: 0, score: 0 },
				},
			],
		})
		const items = await load('piefed')
		expect(fetchMock.mock.calls[0]?.[0]).toBe(
			'https://piefed.social/api/alpha/post/list?sort=Hot&limit=30'
		)
		expect(items).toEqual([
			{
				id: '2654232',
				title: 'A link',
				url: 'https://example.com/a',
				comments: { count: 32, label: 'comment', url: 'https://piefed.social/post/2654232' },
				score: { label: 'point', value: 332 },
				time: Date.parse('2026-11-28T16:40:21.960577Z'),
			},
		])
	})

	it('discuit keeps link posts and scores them by net upvotes', async () => {
		const fetchMock = stubJson({
			posts: [
				{
					type: 'link',
					title: 'A link',
					link: { url: 'https://example.com/a' },
					upvotes: 10,
					downvotes: 2,
					noComments: 5,
					createdAt: '2026-11-28T20:17:05Z',
					publicId: 'abc',
					communityName: 'tech',
				},
				{
					type: 'image',
					title: 'Img',
					link: null,
					upvotes: 1,
					downvotes: 0,
					noComments: 0,
					publicId: 'img',
					communityName: 'pics',
				},
			],
		})
		const items = await load('discuit')
		expect(fetchMock.mock.calls[0]?.[0]).toBe('https://discuit.org/api/posts?limit=30')
		expect(items).toEqual([
			{
				id: 'abc',
				title: 'A link',
				url: 'https://example.com/a',
				comments: { count: 5, label: 'comment', url: 'https://discuit.org/post/abc' },
				score: { label: 'point', value: 8 },
				tag: 'tech',
				time: Date.parse('2026-11-28T20:17:05Z'),
			},
		])
	})
})
