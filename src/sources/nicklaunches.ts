import { type } from 'arktype'
import { safeUrl } from '../format.ts'
import { getJson } from '../net.ts'
import { feedRows, optionalCount, optionalText, text } from './schema.ts'
import { type FeedItem, LIMIT, type SourceAdapter } from './types.ts'

const ENDPOINT = 'https://nicklaunches.com/api/v1/feed/week/'

const productSchema = type({
	'+': 'delete',
	slug: text,
	name: text,
	'tagline?': optionalText,
	'url?': optionalText,
	'productUrl?': optionalText,
	'upvotes?': optionalCount,
	'commentCount?': optionalCount,
})
type Product = typeof productSchema.infer

function toItem(product: Product): FeedItem | undefined {
	const page = safeUrl(product.productUrl)
	const url = safeUrl(product.url) ?? page
	if (!url || !product.name) return undefined
	const item: FeedItem = {
		id: product.slug,
		title: product.name,
		url,
		score: { label: 'upvote', value: product.upvotes ?? 0 },
	}
	if (product.tagline) item.description = product.tagline
	if (page) item.comments = { count: product.commentCount ?? 0, label: 'comment', url: page }
	return item
}

export function parse(input: unknown): FeedItem[] {
	const products = feedRows(input, productSchema, 'items')
	return products.flatMap((product) => toItem(product) ?? []).slice(0, LIMIT)
}

const adapter: SourceAdapter = {
	async fetch(ctx) {
		return parse(await getJson(ENDPOINT, ctx))
	},
}

export default adapter
