import { byPublication, revision } from '../article-dates.ts'
import { htmlToText, safeUrl } from '../format.ts'
import { getText } from '../net.ts'
import { type FeedItem, LIMIT, type SourceAdapter } from './types.ts'

function plainText(field: Element | null): string {
	const text = field?.textContent?.trim() ?? ''
	return field?.getAttribute('type') === 'html' ? htmlToText(text) : text
}

function entriesByDate(feed: Document) {
	const candidates: Array<{ entry: Element; url: string; time: number; modifiedAt?: number }> = []
	for (const entry of feed.querySelectorAll('feed > entry')) {
		const link = entry.querySelector('link[rel="alternate"], link:not([rel])')
		const url = safeUrl(link?.getAttribute('href'))
		if (!url) continue
		const published = Date.parse(entry.querySelector('published')?.textContent ?? '')
		const updated = Date.parse(entry.querySelector('updated')?.textContent ?? '')
		const time = Number.isFinite(published) ? published : updated
		candidates.push({ entry, url, time, ...revision(published, updated) })
	}
	return candidates.sort(byPublication)
}

function selectedEntries(feed: Document, uniqueByUrl: boolean): FeedItem[] {
	const items: FeedItem[] = []
	const seen = new Set<string>()
	for (const { entry, url, time, ...dates } of entriesByDate(feed)) {
		const id = entry.querySelector('id')?.textContent?.trim() || url
		const key = uniqueByUrl ? url : id
		if (seen.has(key)) continue
		const title = plainText(entry.querySelector('title'))
		if (!title) continue
		seen.add(key)
		const item: FeedItem = { id, title, url, ...dates }
		if (Number.isFinite(time)) item.time = time
		const description = plainText(entry.querySelector('summary'))
		if (description) item.description = description
		items.push(item)
		if (items.length === LIMIT) break
	}
	return items
}

function parse(xml: string, uniqueByUrl: boolean): FeedItem[] {
	const feed = new DOMParser().parseFromString(xml, 'application/xml')
	if (feed.documentElement.localName !== 'feed' || feed.querySelector('parsererror'))
		throw new Error('Invalid Atom feed')
	return selectedEntries(feed, uniqueByUrl)
}

export function atom(endpoint: string, { uniqueByUrl = false } = {}): SourceAdapter {
	return {
		async fetch(ctx) {
			return parse(
				await getText(endpoint, ctx, 'application/atom+xml, application/xml;q=0.9'),
				uniqueByUrl
			)
		},
	}
}
