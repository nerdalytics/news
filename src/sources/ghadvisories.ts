import { type InferOutput, object } from 'valibot'
import { safeUrl } from '../format'
import { getJson } from '../net'
import { feedRows, optionalText, text } from './schema'
import { type FeedItem, LIMIT, type SourceAdapter } from './types'

const ENDPOINT = `https://api.github.com/advisories?per_page=${LIMIT}`

const advisorySchema = object({
	ghsa_id: text,
	summary: text,
	html_url: text,
	published_at: optionalText,
	severity: optionalText,
})
type Advisory = InferOutput<typeof advisorySchema>

function toItem(advisory: Advisory): FeedItem | undefined {
	const url = safeUrl(advisory.html_url)
	if (!url) return undefined
	const item: FeedItem = { id: advisory.ghsa_id, title: advisory.summary, url }
	if (advisory.published_at) item.time = Date.parse(advisory.published_at)
	if (advisory.severity) item.tag = advisory.severity
	return item
}

export function parse(input: unknown): FeedItem[] {
	const advisories = feedRows(input, advisorySchema)
	return advisories.flatMap((advisory) => toItem(advisory) ?? []).slice(0, LIMIT)
}

const adapter: SourceAdapter = {
	async fetch(ctx) {
		return parse(await getJson(ENDPOINT, ctx))
	},
}

export default adapter
