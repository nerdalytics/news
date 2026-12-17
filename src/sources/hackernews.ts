import { type } from 'arktype'
import { safeUrl } from '../format.ts'
import { getJson } from '../net.ts'
import { SECOND } from '../time.ts'
import { feedRows, optionalCount, optionalText, text } from './schema.ts'
import { type FeedItem, LIMIT, type SourceAdapter } from './types.ts'

const SEARCH_URL = 'https://hn.algolia.com/api/v1/search'
const FIELDS = 'title,url,points,num_comments,created_at_i'
const FRONT_PAGE_HITS = 30

const hitSchema = type({
	'+': 'delete',
	objectID: text,
	title: text,
	'url?': optionalText,
	'points?': optionalCount,
	'num_comments?': optionalCount,
	'created_at_i?': optionalCount,
})
type Hit = typeof hitSchema.infer

export function frontPageUrl(): string {
	const params = new URLSearchParams({
		attributesToHighlight: '[]',
		attributesToRetrieve: FIELDS,
		hitsPerPage: String(FRONT_PAGE_HITS),
		tags: 'front_page',
	})
	return `${SEARCH_URL}?${params}`
}

export function searchUrl(ids: readonly number[]): string {
	const params = new URLSearchParams({
		attributesToHighlight: '[]',
		attributesToRetrieve: FIELDS,
		hitsPerPage: String(ids.length),
		tags: `(story,poll),(${ids.map((id) => `story_${id}`).join(',')})`,
	})
	return `${SEARCH_URL}?${params}`
}

function toItem(hit: Hit): FeedItem | undefined {
	if (!hit.title) return undefined
	const discussion = `https://news.ycombinator.com/item?id=${encodeURIComponent(hit.objectID)}`
	const item: FeedItem = {
		id: hit.objectID,
		title: hit.title,
		url: safeUrl(hit.url) ?? discussion,
		comments: { count: hit.num_comments ?? 0, label: 'comment', url: discussion },
		score: { label: 'point', value: hit.points ?? 0 },
	}
	if (hit.created_at_i) item.time = hit.created_at_i * SECOND
	return item
}

export function parse(ids: readonly number[], input: unknown): FeedItem[] {
	const hits = feedRows(input, hitSchema, 'hits')
	const byId = new Map(hits.map((hit) => [hit.objectID, hit]))
	const items: FeedItem[] = []
	for (const id of ids) {
		const hit = byId.get(String(id))
		const item = hit && toItem(hit)
		if (item) items.push(item)
	}
	return items.slice(0, LIMIT)
}

export function parseFrontPage(input: unknown): FeedItem[] {
	const hits = feedRows(input, hitSchema, 'hits')
	return hits.flatMap((hit) => toItem(hit) ?? []).slice(0, LIMIT)
}

const adapter: SourceAdapter = {
	async fetch(ctx) {
		return parseFrontPage(await getJson(frontPageUrl(), ctx))
	},
}

export default adapter
