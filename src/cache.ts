import { ageStatus } from './age-range.ts'
import { markUnread } from './reading/read-links.ts'
import { markUnseen } from './reading/seen-by-source.ts'
import { getSettings } from './settings.ts'
import { adapterFor } from './sources/index.ts'
import { normalizeItems } from './sources/items.ts'
import type { FeedItem, SourceMeta } from './sources/types.ts'
import { recordRefresh } from './stats.ts'
import { FEED_PREFIX } from './storage/keys.ts'
import { DAY, MINUTE } from './time.ts'
import { CLOCK_SKEW, isRecord, storedJson, storeJson, timestamp } from './validation.ts'

export interface Feed {
	items: FeedItem[]
	fetchedAt: number
}

const MAX_AGE_MS = 7 * DAY

const memory = new Map<string, Feed>()
const inflight = new Map<string, Promise<Feed>>()

function readStored(id: string): Feed | undefined {
	const feed: unknown = storedJson(FEED_PREFIX + id)
	if (!isRecord(feed) || !timestamp(feed.fetchedAt) || !Array.isArray(feed.items)) return undefined
	const items = normalizeItems(feed.items)
	if (feed.items.length && !items.length) return undefined
	return { items, fetchedAt: feed.fetchedAt }
}

function writeStored(id: string, feed: Feed): void {
	storeJson(FEED_PREFIX + id, feed)
}

export function peek(id: string, now = Date.now()): Feed | undefined {
	const feed = memory.get(id) ?? readStored(id)
	if (!feed || feed.fetchedAt > now + CLOCK_SKEW || now - feed.fetchedAt > MAX_AGE_MS)
		return undefined
	memory.set(id, feed)
	return feed
}

export function isFresh(feed: Feed, source: SourceMeta, now = Date.now()): boolean {
	return now - feed.fetchedAt < source.ttl * MINUTE
}

function applyRevisions(id: string, feed: Feed): void {
	const previous = memory.get(id) ?? readStored(id)
	if (!previous) return
	const prior = new Map(previous.items.map((item) => [item.url, item]))
	const range = getSettings().blocklists[id]?.age
	for (const item of feed.items) {
		const last = prior.get(item.url)
		if (last?.modifiedAt === undefined || last.time !== item.time) continue
		if (item.modifiedAt === undefined || item.modifiedAt <= last.modifiedAt) {
			item.modifiedAt = last.modifiedAt
			continue
		}
		if (!ageStatus(item.time, range, feed.fetchedAt).visible) continue
		markUnread(item.url)
		markUnseen(id, item.url)
	}
}

async function fetchFeed(source: SourceMeta, priority: RequestPriority): Promise<Feed> {
	const items = normalizeItems(await adapterFor(source.id).fetch({ priority }))
	const feed: Feed = { fetchedAt: Date.now(), items }
	applyRevisions(source.id, feed)
	memory.set(source.id, feed)
	writeStored(source.id, feed)
	return feed
}

function report(id: string, startedAt: number, error?: unknown): void {
	const detail = {
		id,
		ms: Math.round(performance.now() - startedAt),
		...(error ? { error: String(error) } : {}),
	}
	dispatchEvent(new CustomEvent('thenews:fetch', { detail }))
}

async function timedFetch(source: SourceMeta, priority: RequestPriority): Promise<Feed> {
	const startedAt = performance.now()
	try {
		const feed = await fetchFeed(source, priority)
		report(source.id, startedAt)
		return feed
	} catch (error) {
		report(source.id, startedAt, error)
		throw error
	}
}

export function refresh(source: SourceMeta, priority: RequestPriority): Promise<Feed> {
	const pending = inflight.get(source.id)
	if (pending !== undefined) return pending
	recordRefresh(source.id)
	const request = timedFetch(source, priority).finally(() => inflight.delete(source.id))
	inflight.set(source.id, request)
	return request
}
