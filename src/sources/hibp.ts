import { getJson } from '../net'
import { type FeedItem, LIMIT, type SourceAdapter } from './types'

const ENDPOINT = 'https://haveibeenpwned.com/api/v3/breaches'

interface Breach {
	Name: string
	Title: string
	AddedDate: string
}

export function parse(breaches: readonly Breach[]): FeedItem[] {
	return breaches
		.slice()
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
		return parse(await getJson<Breach[]>(ENDPOINT, ctx))
	},
}

export default adapter
