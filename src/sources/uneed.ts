import { type InferOutput, object } from 'valibot'
import { safeUrl } from '../format'
import { getJson } from '../net'
import { feedRows, optionalCount, optionalText, text } from './schema'
import { type FeedItem, LIMIT, type SourceAdapter } from './types'

const ENDPOINT = `https://mcp.uneed.best/v1/trending?period=daily&limit=${LIMIT}`

const toolSchema = object({
	slug: text,
	name: text,
	description: optionalText,
	url: optionalText,
	uneed_url: optionalText,
	vote_count: optionalCount,
})
type Tool = InferOutput<typeof toolSchema>

function toItem(tool: Tool): FeedItem | undefined {
	const url = safeUrl(tool.url) ?? safeUrl(tool.uneed_url)
	if (!url || !tool.name) return undefined
	const item: FeedItem = {
		id: tool.slug,
		title: tool.name,
		url,
		score: { label: 'vote', value: tool.vote_count ?? 0 },
	}
	if (tool.description) item.description = tool.description
	return item
}

export function parse(input: unknown): FeedItem[] {
	const tools = feedRows(input, toolSchema, 'ranking')
	return tools.flatMap((tool) => toItem(tool) ?? []).slice(0, LIMIT)
}

const adapter: SourceAdapter = {
	async fetch(ctx) {
		return parse(await getJson(ENDPOINT, ctx))
	},
}

export default adapter
