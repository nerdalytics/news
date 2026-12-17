import { type } from 'arktype'
import { safeUrl, utcDatePath } from '../format.ts'
import { getJson, HttpError, STATUS } from '../net.ts'
import { DAY } from '../time.ts'
import { isRecord } from '../validation.ts'
import { feedRows, integer, optionalText, text } from './schema.ts'
import { type FeedItem, type FetchContext, LIMIT, type SourceAdapter } from './types.ts'

const FEED_URL = 'https://api.wikimedia.org/feed/v1/wikipedia/en/featured'

const YESTERDAY = 1
const DAY_BEFORE = 2

const articleSchema = type({
	'+': 'delete',
	pageid: integer,
	views: integer,
	titles: type({ '+': 'delete', normalized: text }),
	'description?': optionalText,
	content_urls: type({ '+': 'delete', desktop: type({ '+': 'delete', page: text }) }),
})
type Article = typeof articleSchema.infer

function toItem(article: Article): FeedItem | undefined {
	const url = safeUrl(article.content_urls.desktop.page)
	if (!url) return undefined
	const item: FeedItem = {
		id: String(article.pageid),
		title: article.titles.normalized,
		url,
		score: { label: 'view', value: article.views },
	}
	if (article.description) item.description = article.description
	return item
}

export function parse(input: unknown): FeedItem[] {
	if (isRecord(input) && !Object.hasOwn(input, 'mostread')) return []
	const articles = feedRows(input, articleSchema, 'mostread', 'articles')
	return articles.flatMap((article) => toItem(article) ?? []).slice(0, LIMIT)
}

async function mostRead(daysAgo: number, ctx: FetchContext): Promise<FeedItem[]> {
	const day = new Date(Date.now() - daysAgo * DAY)
	try {
		return parse(await getJson(`${FEED_URL}/${utcDatePath(day)}`, ctx))
	} catch (error) {
		if (error instanceof HttpError && error.status === STATUS.notFound) return []
		throw error
	}
}

const adapter: SourceAdapter = {
	async fetch(ctx) {
		const items = await mostRead(YESTERDAY, ctx)
		return items.length > 0 ? items : mostRead(DAY_BEFORE, ctx)
	},
}

export default adapter
