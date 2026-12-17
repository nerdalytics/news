import { type } from 'arktype'
import { safeUrl } from '../format.ts'
import { getJson } from '../net.ts'
import { feedRows, optionalCount, optionalText, text } from './schema.ts'
import { type FeedItem, LIMIT, type SourceAdapter } from './types.ts'

const ENDPOINT = `https://mcp.uneed.best/v1/trending?period=daily&limit=${LIMIT}`

const toolSchema = type({
	'+': 'delete',
	slug: text,
	name: text,
	'description?': optionalText,
	'url?': optionalText,
	'uneed_url?': optionalText,
	'vote_count?': optionalCount,
})
type Tool = typeof toolSchema.infer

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
