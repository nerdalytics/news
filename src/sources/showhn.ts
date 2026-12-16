import { getJson } from '../net'
import { parse, searchUrl } from './hackernews'
import { feedRows, integer } from './schema'
import type { SourceAdapter } from './types'

const SHOW_URL = 'https://hacker-news.firebaseio.com/v0/showstories.json'
const CANDIDATES = 30

const adapter: SourceAdapter = {
	async fetch(ctx) {
		const values = feedRows(await getJson(SHOW_URL, ctx), integer)
		const ids = values.filter((id) => id > 0).slice(0, CANDIDATES)
		if (!ids.length) return []
		return parse(ids, await getJson(searchUrl(ids), ctx))
	},
}

export default adapter
