import { describe, expect, it } from 'vitest'
import { HostedFeedError, hostedUrl, parse as parseHosted } from '../src/sources/hosted.ts'

const lobstersFeedUrl =
	/^https:\/\/raw\.githubusercontent\.com\/[^/]+\/[^/]+\/data-lobsters\/feed\.json$/

describe('hosted feeds', () => {
	const entry = {
		comments: { count: 9, label: 'comment', url: 'https://lobste.rs/s/abc/story' },
		id: 'abc',
		score: { label: 'point', value: 45 },
		time: 1_794_834_131_963,
		title: 'A story',
		url: 'https://example.com/story',
	}

	it('reads the file a workflow publishes', () => {
		const feed = parseHosted({
			generatedAt: 1_794_874_500_000,
			items: [entry],
			source: 'lobsters',
		})
		expect(feed.generatedAt).toBe(1_794_874_500_000)
		expect(feed.items).toEqual([entry])
	})

	it('keeps the rank of a feed that does not start at 1', () => {
		const feed = parseHosted({ generatedAt: 1, items: [{ ...entry, rank: 41 }] })
		expect(feed.items[0]?.rank).toBe(41)
	})

	it('drops entries without a title or with an unsafe link', () => {
		const feed = parseHosted({
			generatedAt: 1,
			items: [entry, { title: 'No link' }, { title: 'Bad', url: 'javascript:alert(1)' }, null],
		})
		expect(feed.items).toHaveLength(1)
	})

	it('drops an unsafe comments link but keeps the entry', () => {
		const feed = parseHosted({
			generatedAt: 1,
			items: [{ ...entry, comments: { count: 1, url: 'javascript:alert(1)' } }],
		})
		expect(feed.items[0]?.comments).toBeUndefined()
	})

	it('rejects a file without a generation time or without entries', () => {
		expect(() => parseHosted({ items: [entry] })).toThrow(HostedFeedError)
		expect(() => parseHosted({ generatedAt: 1, items: [] })).toThrow(HostedFeedError)
		expect(() => parseHosted('nonsense')).toThrow(HostedFeedError)
	})

	it('reads each source from its own branch of the repository', () => {
		expect(hostedUrl('lobsters')).toMatch(lobstersFeedUrl)
	})
})
