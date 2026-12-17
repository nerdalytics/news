import { type } from 'arktype'
import { getJson } from '../net.ts'
import { feedRows, optionalCount, optionalText, text } from './schema.ts'
import { type FeedItem, LIMIT, type SourceAdapter } from './types.ts'

const ENDPOINT = `https://huggingface.co/api/models?sort=trendingScore&limit=${LIMIT}`

const modelSchema = type({
	'+': 'delete',
	id: text,
	'likes?': optionalCount,
	'pipeline_tag?': optionalText,
	'createdAt?': optionalText,
})
type Model = typeof modelSchema.infer

function toItem(model: Model): FeedItem {
	const item: FeedItem = {
		id: model.id,
		title: model.id,
		url: `https://huggingface.co/${model.id.split('/').map(encodeURIComponent).join('/')}`,
		score: { label: 'like', value: model.likes ?? 0 },
	}
	if (model.pipeline_tag) item.tag = model.pipeline_tag
	if (model.createdAt) item.time = Date.parse(model.createdAt)
	return item
}

export function parse(input: unknown): FeedItem[] {
	const models = feedRows(input, modelSchema)
	return models.map(toItem).slice(0, LIMIT)
}

const adapter: SourceAdapter = {
	async fetch(ctx) {
		return parse(await getJson(ENDPOINT, ctx))
	},
}

export default adapter
