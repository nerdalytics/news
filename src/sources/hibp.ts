import { type } from 'arktype'
import { getJson } from '../net.ts'
import { feedRows, text } from './schema.ts'
import { type FeedItem, LIMIT, type SourceAdapter } from './types.ts'

const ENDPOINT = 'https://haveibeenpwned.com/api/v3/breaches'

const breachSchema = type({ '+': 'delete', Name: text, Title: text, AddedDate: text })

export function parse(input: unknown): FeedItem[] {
	const breaches = feedRows(input, breachSchema)
	return breaches
		.sort((a, b) => Date.parse(b.AddedDate) - Date.parse(a.AddedDate))
		.slice(0, LIMIT)
		.map((breach) => ({
			id: breach.Name,
			title: breach.Title,
			url: `https://haveibeenpwned.com/PwnedWebsites#${encodeURIComponent(breach.Name)}`,
			time: Date.parse(breach.AddedDate),
		}))
}

const adapter: SourceAdapter = {
	async fetch(ctx) {
		return parse(await getJson(ENDPOINT, ctx))
	},
}

export default adapter
