import { type } from 'arktype'
import { byPublication, revision } from '../article-dates.ts'
import { safeUrl } from '../format.ts'
import { getJson } from '../net.ts'
import { feedRows, optionalText, text } from './schema.ts'
import { type FeedItem, LIMIT, type SourceAdapter } from './types.ts'

const ENDPOINT = `https://api.github.com/advisories?per_page=${LIMIT}`

const advisorySchema = type({
	'+': 'delete',
	'updated_at?': optionalText,
	ghsa_id: text,
	summary: text,
	html_url: text,
	'published_at?': optionalText,
	'severity?': optionalText,
})
type Advisory = typeof advisorySchema.infer

function toItem(advisory: Advisory): FeedItem | undefined {
	const url = safeUrl(advisory.html_url)
	if (!url) return undefined
	const item: FeedItem = { id: advisory.ghsa_id, title: advisory.summary, url }
	if (advisory.published_at) {
		item.time = Date.parse(advisory.published_at)
		Object.assign(item, revision(item.time, Date.parse(advisory.updated_at ?? '')))
	}
	if (advisory.severity) item.tag = advisory.severity
	return item
}

export function parse(input: unknown): FeedItem[] {
	const advisories = feedRows(input, advisorySchema)
	return advisories
		.flatMap((advisory) => toItem(advisory) ?? [])
		.sort(byPublication)
		.slice(0, LIMIT)
}

const adapter: SourceAdapter = {
	async fetch(ctx) {
		return parse(await getJson(ENDPOINT, ctx))
	},
}

export default adapter
