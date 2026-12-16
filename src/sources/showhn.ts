import { getJson } from '../net'
import { parse, type SearchResponse, searchUrl } from './hackernews'
import type { SourceAdapter } from './types'

const SHOW_URL = 'https://hacker-news.firebaseio.com/v0/showstories.json'
const CANDIDATES = 30

const adapter: SourceAdapter = {
	async fetch(ctx) {
		const values = await getJson<unknown>(SHOW_URL, ctx)
		if (!Array.isArray(values)) throw new Error('Invalid story list')
		const ids = values.filter((id) => Number.isSafeInteger(id) && id > 0).slice(0, CANDIDATES)
		if (!ids.length) return []
		return parse(ids, await getJson<SearchResponse>(searchUrl(ids), ctx))
	},
}

export default adapter
