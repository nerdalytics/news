import { SEEN_PREFIX } from '../storage/keys.ts'
import { createUrlList, type UrlList } from '../url-list.ts'

const MAX_ENTRIES = 200

const lists = new Map<string, UrlList>()

function listFor(sourceId: string): UrlList {
	let list = lists.get(sourceId)
	if (!list) {
		list = createUrlList(SEEN_PREFIX + sourceId, MAX_ENTRIES)
		lists.set(sourceId, list)
	}
	return list
}

export function isSeen(sourceId: string, url: string): boolean {
	return listFor(sourceId).has(url)
}

export function markSeen(sourceId: string, urls: readonly string[]): void {
	if (urls.length > 0) listFor(sourceId).addAll(urls)
}

export function markUnseen(sourceId: string, url: string): void {
	listFor(sourceId).delete(url)
}
