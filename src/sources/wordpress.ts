import { htmlToText, safeUrl } from '../format'
import { getJson } from '../net'
import { type FeedItem, LIMIT, type SourceAdapter } from './types'

function plainText(field: unknown): string {
	if (
		!field ||
		typeof field !== 'object' ||
		!('rendered' in field) ||
		typeof field.rendered !== 'string'
	)
		return ''
	return htmlToText(field.rendered)
}

export function parse(posts: unknown): FeedItem[] {
	if (!Array.isArray(posts)) throw new Error('Invalid WordPress response')
	const items: FeedItem[] = []
	const seen = new Set<string>()
	for (const post of posts) {
		const url = safeUrl(post?.link)
		const title = plainText(post?.title)
		if (!url || !title || seen.has(url)) continue
		seen.add(url)
		const item: FeedItem = {
			id: typeof post.id === 'number' || typeof post.id === 'string' ? String(post.id) : url,
			title,
			url,
		}
		const description = plainText(post.excerpt)
		if (description) item.description = description
		const time = Date.parse(`${post.date_gmt}Z`)
		if (Number.isFinite(time)) item.time = time
		items.push(item)
		if (items.length === LIMIT) break
	}
	return items
}

export function wordpress(home: string): SourceAdapter {
	const url = `${home}wp-json/wp/v2/posts?per_page=${LIMIT}&_fields=id,link,title,date_gmt,excerpt`
	return {
		async fetch(ctx) {
			return parse(await getJson(url, ctx))
		},
	}
}
