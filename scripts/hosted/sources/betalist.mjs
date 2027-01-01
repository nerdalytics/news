import { byPublication, revision } from '../../../src/article-dates.ts'
import { decodeXml, getText } from '../lib.mjs'

const ALTERNATE_LINK_PATTERN = /<link[^>]*rel="alternate"[^>]*href="([^"]+)"/

const ENDPOINT = 'https://betalist.com/startups/feed_original'

function tag(entry, name) {
	const match = new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`).exec(entry)
	return match ? decodeXml(match[1].trim()) : ''
}

function withoutTracking(link) {
	const url = new URL(link)
	for (const key of [...url.searchParams.keys()]) {
		if (key.startsWith('utm_')) url.searchParams.delete(key)
	}
	return url.href
}

function toItem(entry) {
	const time = Date.parse(tag(entry, 'published'))
	const link = ALTERNATE_LINK_PATTERN.exec(entry)
	const [name, ...rest] = tag(entry, 'title').split(' – ')
	return {
		description: rest.join(' – ') || undefined,
		id: tag(entry, 'id'),
		time,
		...revision(time, Date.parse(tag(entry, 'updated'))),
		title: name,
		url: link ? withoutTracking(decodeXml(link[1])) : '',
	}
}

export default async function fetchItems() {
	const feed = await getText(ENDPOINT, { headers: { Accept: 'application/atom+xml' } })
	return feed.split('<entry>').slice(1).map(toItem).sort(byPublication)
}
