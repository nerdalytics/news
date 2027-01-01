import { type } from 'arktype'
import { byPublication, revision } from '../article-dates.ts'
import { getJson } from '../net.ts'
import { feedRows, optionalText, text } from './schema.ts'
import { type FeedItem, LIMIT, type SourceAdapter } from './types.ts'

const ENDPOINT = 'https://haveibeenpwned.com/api/v3/breaches'

const breachSchema = type({
	'+': 'delete',
	Name: text,
	Title: text,
	AddedDate: text,
	'ModifiedDate?': optionalText,
})

export function parse(input: unknown): FeedItem[] {
	const breaches = feedRows(input, breachSchema)
	return breaches
		.map((breach) => {
			const time = Date.parse(breach.AddedDate)
			return {
				id: breach.Name,
				title: breach.Title,
				url: `https://haveibeenpwned.com/PwnedWebsites#${encodeURIComponent(breach.Name)}`,
				time,
				...revision(time, Date.parse(breach.ModifiedDate ?? '')),
			}
		})
		.sort(byPublication)
		.slice(0, LIMIT)
}

const adapter: SourceAdapter = {
	async fetch(ctx) {
		return parse(await getJson(ENDPOINT, ctx))
	},
}

export default adapter
