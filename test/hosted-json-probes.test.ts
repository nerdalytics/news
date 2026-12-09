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
