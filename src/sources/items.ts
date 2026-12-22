import { MAX_URL_LENGTH } from '../feed-input.mjs'
import { safeUrl } from '../format.ts'
import { counter, isRecord, plainText, timestamp } from '../validation.ts'
import { type FeedItem, LIMIT } from './types.ts'

const MAX_TITLE = 1024
const MAX_DESCRIPTION = 8192
const MAX_LABEL = 128

function field(value: unknown, limit: number): string {
	return typeof value === 'string' ? plainText(value.slice(0, limit)) : ''
}

function copyCounts(item: FeedItem, score: unknown, comments: unknown): void {
	if (isRecord(score) && typeof score.value === 'number' && counter(Math.abs(score.value))) {
		const label = field(score.label, MAX_LABEL)
		if (label) item.score = { label, value: score.value }
	}
	if (!isRecord(comments) || !counter(comments.count)) return
	const url = safeUrl(comments.url)
	if (url)
		item.comments = {
			count: comments.count,
			label: field(comments.label, MAX_LABEL) || 'comment',
			url,
		}
}

function toItem(entry: unknown): FeedItem | undefined {
	if (!isRecord(entry)) return undefined
	const url = safeUrl(entry.url)
	const title = field(entry.title, MAX_TITLE)
	if (!url || !title) return undefined
	const id = counter(entry.id) ? String(entry.id) : field(entry.id, MAX_URL_LENGTH)
	const item: FeedItem = { id: id || url, title, url }
	const description = field(entry.description, MAX_DESCRIPTION)
	const tag = field(entry.tag, MAX_LABEL)
	if (description) item.description = description
	if (tag) item.tag = tag
	if (timestamp(entry.time)) {
		item.time = entry.time
		if (timestamp(entry.modifiedAt)) item.modifiedAt = Math.max(entry.time, entry.modifiedAt)
	}
	if (counter(entry.rank) && Number.isInteger(entry.rank)) item.rank = entry.rank
	copyCounts(item, entry.score, entry.comments)
	return item
}

export function normalizeItems(entries: readonly unknown[]): FeedItem[] {
	const items: FeedItem[] = []
	for (const entry of entries) {
		const item = toItem(entry)
		if (item) items.push(item)
		if (items.length === LIMIT) break
	}
	return items
}
