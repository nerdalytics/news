import { type } from 'arktype'
import { safeUrl } from '../format.ts'
import { getJson } from '../net.ts'
import { feedRows, optionalCount, optionalText, text } from './schema.ts'
import { type FeedItem, LIMIT, type SourceAdapter } from './types.ts'

const ENDPOINT = `https://kxdushqmihjyuddcwkpw.supabase.co/functions/v1/api-v1/products/top?n=${LIMIT}&period=week`

const productSchema = type({
	'+': 'delete',
	id: text,
	name: text,
	'tagline?': optionalText,
	'website_url?': optionalText,
	'url?': optionalText,
	'upvotes?': optionalCount,
	'created_at?': optionalText,
})
type Product = typeof productSchema.infer

function toItem(product: Product): FeedItem | undefined {
	const url = safeUrl(product.website_url) ?? safeUrl(product.url)
	if (!url || !product.name) return undefined
	const item: FeedItem = {
		id: product.id,
		title: product.name,
		url,
		score: { label: 'upvote', value: product.upvotes ?? 0 },
	}
	if (product.tagline) item.description = product.tagline
	if (product.created_at) item.time = Date.parse(product.created_at)
	return item
}

export function parse(input: unknown): FeedItem[] {
	const products = feedRows(input, productSchema, 'results')
	return products.flatMap((product) => toItem(product) ?? []).slice(0, LIMIT)
}

const adapter: SourceAdapter = {
	async fetch(ctx) {
		return parse(await getJson(ENDPOINT, ctx))
	},
}

export default adapter
