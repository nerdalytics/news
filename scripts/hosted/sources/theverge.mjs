import { byPublication } from '../../../src/article-dates.ts'
import { getText, parseFeed } from '../lib.mjs'

const ENDPOINT = 'https://www.theverge.com/rss/index.xml'

export default async function fetchItems() {
	const feed = await getText(ENDPOINT, {
		headers: { Accept: 'application/atom+xml, application/xml;q=0.9' },
	})
	return parseFeed(feed).sort(byPublication)
}
