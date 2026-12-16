import { type InferOutput, object } from 'valibot'
import { safeUrl } from '../format'
import { getJson } from '../net'
import { feedRows, integer, optionalCount, optionalText, text } from './schema'
import { type FeedItem, LIMIT, type SourceAdapter } from './types'

const TOP_DAYS = 1
const ENDPOINT = `https://dev.to/api/articles?top=${TOP_DAYS}&per_page=${LIMIT}`

const articleSchema = object({
	id: integer,
	title: text,
	url: text,
	description: optionalText,
	comments_count: optionalCount,
	public_reactions_count: optionalCount,
	published_at: optionalText,
})
export type Article = InferOutput<typeof articleSchema>

function toItem(article: Article): FeedItem | undefined {
	const url = safeUrl(article.url)
	if (!url) return undefined
	const item: FeedItem = {
		id: String(article.id),
		title: article.title,
		url,
		comments: { count: article.comments_count ?? 0, label: 'comment', url: `${url}#comments` },
		score: { label: 'reaction', value: article.public_reactions_count ?? 0 },
	}
	if (article.description) item.description = article.description
	if (article.published_at) item.time = Date.parse(article.published_at)
	return item
}

export function parse(input: unknown): FeedItem[] {
	const articles = feedRows(input, articleSchema)
	return articles.flatMap((article) => toItem(article) ?? []).slice(0, LIMIT)
}

const adapter: SourceAdapter = {
	async fetch(ctx) {
		return parse(await getJson(ENDPOINT, ctx))
	},
}

export default adapter
