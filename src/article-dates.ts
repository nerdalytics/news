import { webUrl } from './feed-input.mjs'
import type { FeedItem } from './sources/types.ts'

const alphanumeric = new Intl.Collator('en', { numeric: true })

type Article = Pick<FeedItem, 'time' | 'url'>

function published(item: Article): number {
	return item.time !== undefined && Number.isFinite(item.time) ? item.time : -Infinity
}

export function byPublication(a: Article, b: Article): number {
	const left = published(a)
	const right = published(b)
	if (left !== right) return right - left
	const first = webUrl(a.url)
	const second = webUrl(b.url)
	if (!first || !second) return Number(!first) - Number(!second)
	return alphanumeric.compare(first, second) || (first === second ? 0 : first < second ? -1 : 1)
}

export function revision(time: number, modified: number): Pick<FeedItem, 'modifiedAt'> {
	return Number.isFinite(time) && Number.isFinite(modified)
		? { modifiedAt: Math.max(time, modified) }
		: {}
}
