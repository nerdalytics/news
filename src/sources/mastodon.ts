import { type } from 'arktype'
import { safeUrl } from '../format.ts'
import { getJson } from '../net.ts'
import { feedRows, feedValue, optionalText, text } from './schema.ts'
import { type FeedItem, LIMIT, type SourceAdapter } from './types.ts'

const historySchema = type({ uses: 'string', '+': 'delete' }).array()
const ENDPOINT = `https://mastodon.social/api/v1/trends/links?limit=${LIMIT}`

const trendLinkSchema = type({
	'+': 'delete',
	url: text,
	title: text,
	'description?': optionalText,
	'provider_name?': optionalText,
	'published_at?': optionalText,
	'history?': type('unknown').pipe((value) => feedValue(value, historySchema)),
})
type TrendLink = typeof trendLinkSchema.infer

const SHARE_DAYS = 2

function recentUses(link: TrendLink): number {
	const days = link.history?.slice(0, SHARE_DAYS) ?? []
	return days.reduce((sum, day) => sum + (Number(day.uses) || 0), 0)
}

function toItem(link: TrendLink): FeedItem | undefined {
	const url = safeUrl(link.url)
	if (!url || !link.title) return undefined
	const item: FeedItem = {
		id: url,
		title: link.title,
		url,
		score: { label: 'share', value: recentUses(link) },
	}
	if (link.description) item.description = link.description
	if (link.provider_name) item.tag = link.provider_name
	if (link.published_at) item.time = Date.parse(link.published_at)
	return item
}

export function parse(input: unknown): FeedItem[] {
	const links = feedRows(input, trendLinkSchema)
	return links.flatMap((link) => toItem(link) ?? []).slice(0, LIMIT)
}

const adapter: SourceAdapter = {
	async fetch(ctx) {
		return parse(await getJson(ENDPOINT, ctx))
	},
}

export default adapter
