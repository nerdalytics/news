import { safeUrl } from '../format'
import { getJson } from '../net'
import { type FeedItem, LIMIT, type SourceAdapter } from './types'

const ENDPOINT = `https://api.github.com/advisories?per_page=${LIMIT}`

interface Advisory {
	ghsa_id: string
	summary: string
	html_url: string
	published_at?: string
	severity?: string
}

function toItem(advisory: Advisory): FeedItem | undefined {
	const url = safeUrl(advisory.html_url)
	if (!url) return undefined
	const item: FeedItem = { id: advisory.ghsa_id, title: advisory.summary, url }
	if (advisory.published_at) item.time = Date.parse(advisory.published_at)
	if (advisory.severity) item.tag = advisory.severity
	return item
}

export function parse(advisories: readonly Advisory[]): FeedItem[] {
	return advisories.flatMap((advisory) => toItem(advisory) ?? []).slice(0, LIMIT)
}

const adapter: SourceAdapter = {
	async fetch(ctx) {
		return parse(await getJson<Advisory[]>(ENDPOINT, ctx))
	},
}

export default adapter
