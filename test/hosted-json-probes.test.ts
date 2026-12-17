import { afterEach, describe, expect, it, vi } from 'vitest'

afterEach(() => {
	vi.unstubAllGlobals()
})

function stubJson(payload: unknown) {
	const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => Response.json(payload))
	vi.stubGlobal('fetch', fetchMock)
	return fetchMock
}

async function load(id: string) {
	const { default: fetchItems } = await import(`../scripts/hosted/sources/${id}.mjs`)
	return fetchItems()
}

describe('hosted JSON probes', () => {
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

describe('Product Hunt', () => {
	afterEach(() => {
		vi.unstubAllEnvs()
		vi.useRealTimers()
	})

	it('requests the last day of ranked launches and preserves the discussion link', async () => {
		vi.useFakeTimers()
		vi.setSystemTime(new Date('2026-12-17T08:15:00Z'))
		vi.stubEnv('PRODUCTHUNT_TOKEN', 'fixture')
		const node = {
			id: 'one',
			name: 'Reader',
			tagline: 'Read news',
			votesCount: 42,
			commentsCount: 3,
			url: 'https://example.org/discuss',
			website: 'https://example.org/',
			createdAt: '2026-12-16T18:00:00Z',
		}
		const fetch = stubJson({
			data: { posts: { edges: [{ node }, { node: { ...node, id: 'two', website: null } }] } },
		})
		const items = await load('producthunt')
		expect(fetch).toHaveBeenCalledExactlyOnceWith(
			'https://api.producthunt.com/v2/api/graphql',
			expect.objectContaining({
				method: 'POST',
				headers: expect.objectContaining({
					Authorization: 'Bearer fixture',
					'Content-Type': 'application/json',
					Accept: 'application/json',
				}),
			})
		)
		const body = JSON.parse(String(fetch.mock.calls[0]?.[1]?.body))
		expect(body.variables).toEqual({ after: '2026-12-16T08:15:00.000Z', first: 20 })
		expect(body.query).toContain('posts(order: RANKING, postedAfter: $after, first: $first)')
		expect(items[0]).toEqual({
			id: 'one',
			title: 'Reader',
			description: 'Read news',
			url: node.website,
			time: Date.parse(node.createdAt),
			comments: { count: 3, label: 'comment', url: node.url },
			score: { label: 'upvote', value: 42 },
		})
		expect(items[1]).toMatchObject({ id: 'two', url: node.url })
	})

	it('fails before sending a request without credentials', async () => {
		vi.stubEnv('PRODUCTHUNT_TOKEN', undefined)
		const fetch = stubJson({})
		await expect(load('producthunt')).rejects.toThrow('PRODUCTHUNT_TOKEN')
		expect(fetch).not.toHaveBeenCalled()
	})

	it('surfaces GraphQL errors even with a successful HTTP response', async () => {
		vi.stubEnv('PRODUCTHUNT_TOKEN', 'fixture')
		stubJson({ errors: [{ message: 'quota exceeded' }] })
		await expect(load('producthunt')).rejects.toThrow('Product Hunt answered: quota exceeded')
	})
})

it('keeps Lobsters self posts linked to their discussions', async () => {
	const url = 'https://lobste.rs/s/example'
	stubJson([
		{
			short_id: 'story',
			title: 'Question',
			created_at: '2026-12-16',
			url: '',
			comments_url: url,
			comment_count: 2,
			score: 9,
		},
	])
	expect(await load('lobsters')).toEqual([
		{
			id: 'story',
			title: 'Question',
			url,
			time: Date.parse('2026-12-16'),
			comments: { count: 2, label: 'comment', url },
			score: { label: 'point', value: 9 },
		},
	])
})

it('falls back to the DevHunt listing when a demo is unavailable', async () => {
	const tool = { id: 42, name: 'Demo', slogan: 'Try it', votes_count: 10, slug: 'demo' }
	stubJson({
		launches: [
			{ rank: 1, tool },
			{ rank: 2, tool: { ...tool, id: 43, demo_url: 'https://example.org/' } },
		],
	})
	const items = await load('devhunt')
	expect(items[0]).toEqual({
		id: '42',
		title: 'Demo',
		description: 'Try it',
		rank: 1,
		score: { label: 'vote', value: 10 },
		url: 'https://devhunt.org/tool/demo',
	})
	expect(items[1].url).toBe('https://example.org/')
})
