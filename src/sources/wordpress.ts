import { fallback, object, optional, union } from 'valibot'
import { htmlToText, safeUrl } from '../format'
import { getJson } from '../net'
import { feedRows, integer, optionalText, text } from './schema'
import { type FeedItem, LIMIT, type SourceAdapter } from './types'

const rendered = object({ rendered: text })
const postSchema = object({
	id: fallback(optional(union([integer, text])), undefined),
	title: rendered,
	link: text,
	excerpt: fallback(optional(rendered), undefined),
	date_gmt: optionalText,
})

export function parse(input: unknown): FeedItem[] {
	const posts = feedRows(input, postSchema)
	const items: FeedItem[] = []
	const seen = new Set<string>()
	for (const post of posts) {
		const url = safeUrl(post.link)
		const title = htmlToText(post.title.rendered)
		if (!url || !title || seen.has(url)) continue
		seen.add(url)
		const item: FeedItem = {
			id: String(post.id ?? url),
			title,
			url,
		}
		const description = post.excerpt && htmlToText(post.excerpt.rendered)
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
