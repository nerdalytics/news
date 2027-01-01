import { describe, expect, it } from 'vitest'
import { parse as parseNextWeb } from '../src/sources/thenextweb.ts'
import { parse as parseWikipedia } from '../src/sources/wikipedia.ts'

describe('Wikipedia', () => {
	it('maps the most read articles', () => {
		const [item] = parseWikipedia({
			mostread: {
				articles: [
					{
						content_urls: { desktop: { page: 'https://en.wikipedia.org/wiki/Example' } },
						description: 'An example',
						pageid: 5,
						titles: { normalized: 'Example' },
						views: 727_529,
					},
				],
			},
		})
		expect(item).toEqual({
			description: 'An example',
			id: '5',
			score: { label: 'view', value: 727_529 },
			title: 'Example',
			url: 'https://en.wikipedia.org/wiki/Example',
		})
	})

	it('returns nothing for a day without a list', () => {
		expect(parseWikipedia({})).toEqual([])
	})
})

describe('The Next Web', () => {
	const feed = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/">
<channel>
	<title>The Next Web</title>
	<link>https://thenextweb.com</link>
	<item>
		<title>First &amp; foremost</title>
		<link>https://thenextweb.com/news/first</link>
		<pubDate>Sun, 15 Nov 2026 20:22:54 +0000</pubDate>
		<dc:creator><![CDATA[A Writer]]></dc:creator>
		<category><![CDATA[Business]]></category>
		<category><![CDATA[Chips]]></category>
		<guid isPermaLink="false">TheNextWeb=abc</guid>
		<description><![CDATA[<p>Ignored <b>markup</b></p>]]></description>
	</item>
	<item>
		<title>No link, so it is skipped</title>
	</item>
</channel>
</rss>`

	it('reads title, link, date and first category of each entry', () => {
		expect(parseNextWeb(feed)).toEqual([
			{
				id: 'TheNextWeb=abc',
				tag: 'Business',
				time: Date.parse('2026-11-15T20:22:54Z'),
				title: 'First & foremost',
				url: 'https://thenextweb.com/news/first',
			},
		])
	})
})
