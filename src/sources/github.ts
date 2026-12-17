import { type } from 'arktype'
import { safeUrl, utcDate } from '../format.ts'
import { getJson } from '../net.ts'
import { DAY } from '../time.ts'
import { feedRows, integer, optionalText, text } from './schema.ts'
import { type FeedItem, LIMIT, type SourceAdapter } from './types.ts'

const SEARCH_URL = 'https://api.github.com/search/repositories'
const WINDOW_DAYS = 7

const repositorySchema = type({
	'+': 'delete',
	id: integer,
	full_name: text,
	html_url: text,
	'description?': optionalText,
	stargazers_count: integer,
	'language?': optionalText,
	'created_at?': optionalText,
})
type Repository = typeof repositorySchema.infer

export function searchUrl(now = new Date()): string {
	const since = utcDate(new Date(now.getTime() - WINDOW_DAYS * DAY))
	const params = new URLSearchParams({
		order: 'desc',
		per_page: String(LIMIT),
		q: `created:>${since}`,
		sort: 'stars',
	})
	return `${SEARCH_URL}?${params}`
}

function toItem(repository: Repository): FeedItem | undefined {
	const url = safeUrl(repository.html_url)
	if (!url) return undefined
	const item: FeedItem = {
		id: String(repository.id),
		title: repository.full_name,
		url,
		score: { label: 'star', value: repository.stargazers_count },
	}
	if (repository.description) item.description = repository.description
	if (repository.language) item.tag = repository.language
	if (repository.created_at) item.time = Date.parse(repository.created_at)
	return item
}

export function parse(input: unknown): FeedItem[] {
	const repositories = feedRows(input, repositorySchema, 'items')
	return repositories.flatMap((repository) => toItem(repository) ?? []).slice(0, LIMIT)
}

const adapter: SourceAdapter = {
	async fetch(ctx) {
		return parse(await getJson(searchUrl(), ctx))
	},
}

export default adapter
