import { htmlToText, safeUrl } from '../format.ts'
import { getText } from '../net.ts'
import { type FeedItem, LIMIT, type SourceAdapter } from './types.ts'

function plainText(field: Element | null): string {
	const text = field?.textContent?.trim() ?? ''
	return field?.getAttribute('type') === 'html' ? htmlToText(text) : text
}

function parse(xml: string, uniqueByUrl: boolean): FeedItem[] {
	const feed = new DOMParser().parseFromString(xml, 'application/xml')
	if (feed.documentElement.localName !== 'feed' || feed.querySelector('parsererror'))
		throw new Error('Invalid Atom feed')
	const items: FeedItem[] = []
	const seen = new Set<string>()
	for (const entry of feed.querySelectorAll('feed > entry')) {
		const link = entry.querySelector('link[rel="alternate"], link:not([rel])')
		const url = safeUrl(link?.getAttribute('href'))
		const title = plainText(entry.querySelector('title'))
		if (!url || !title) continue
		const id = entry.querySelector('id')?.textContent?.trim() || url
		const key = uniqueByUrl ? url : id
		if (seen.has(key)) continue
		seen.add(key)
		const item: FeedItem = { id, title, url }
		const description = plainText(entry.querySelector('summary'))
		if (description) item.description = description
		const date = entry.querySelector('published') ?? entry.querySelector('updated')
		const time = Date.parse(date?.textContent ?? '')
		if (Number.isFinite(time)) item.time = time
		items.push(item)
		if (items.length === LIMIT) break
	}
	return items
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
