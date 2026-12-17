import { m } from './i18n/index.ts'
import { counter, isRecord, isSourceId, storedJson, timestamp } from './validation.ts'

export const PERIODS = ['day', 'week', 'month', 'year', 'all'] as const
export type Period = (typeof PERIODS)[number]

export const PERIOD_LABELS: Record<Period, string> = {
	day: m.stats.today,
	week: m.stats.thisWeek,
	month: m.stats.thisMonth,
	year: m.stats.thisYear,
	all: m.stats.total,
}

export const KINDS = ['opens', 'clicks', 'refreshes', 'scroll'] as const
export type Kind = (typeof KINDS)[number]

export interface Bucket {
	at: number
	opens: number
	clicks: number
	refreshes: number
	scroll: number
}

export type StatsStore = Record<string, Partial<Record<Period, Bucket>>>

const KEY = 'thenews:stats:v1'
const DAY = 86_400_000

function periodStart(period: Period, now: number): number {
	const date = new Date(now)
	date.setHours(0, 0, 0, 0)
	if (period === 'week') date.setDate(date.getDate() - ((date.getDay() + 6) % 7))
	if (period === 'month') date.setDate(1)
	if (period === 'year') date.setMonth(0, 1)
	if (period === 'all') return 0
	return date.getTime()
}

export function validBucket(value: unknown): value is Bucket {
	return isRecord(value) && timestamp(value.at) && KINDS.every((key) => counter(value[key]))
}

export function parseStats(stored: unknown): StatsStore {
	if (!isRecord(stored)) return {}
	const store: StatsStore = {}
	for (const [id, entry] of Object.entries(stored)) {
		if (!isSourceId(id) || !isRecord(entry)) continue
		for (const period of PERIODS) {
			const bucket = entry[period]
			if (!validBucket(bucket)) continue
			const { at, opens, clicks, refreshes, scroll } = bucket
			store[id] ??= {}
			const periods = store[id]
			periods[period] = { at, opens, clicks, refreshes, scroll }
		}
	}
	return store
}

function load(): StatsStore {
	try {
		return parseStats(storedJson(KEY))
	} catch {
		return {}
	}
}

function save(store: StatsStore): void {
	try {
		localStorage.setItem(KEY, JSON.stringify(store))
	} catch {}
}

export function record(kind: Kind, sourceId: string, amount = 1, now = Date.now()): void {
	if (!isSourceId(sourceId) || !counter(amount) || amount === 0) return
	const store = load()
	let entry = store[sourceId]
	if (!entry) {
		entry = {}
		store[sourceId] = entry
	}
	for (const period of PERIODS) {
		const start = period === 'all' ? (entry[period]?.at ?? now) : periodStart(period, now)
		let bucket = entry[period]
		if (!bucket || bucket.at !== start) {
			bucket = { at: start, opens: 0, clicks: 0, refreshes: 0, scroll: 0 }
			entry[period] = bucket
		}
		bucket[kind] = Math.min(Number.MAX_SAFE_INTEGER, bucket[kind] + amount)
	}
	save(store)
}

export const recordOpen = (id: string, now?: number): void => record('opens', id, 1, now)
export const recordClick = (id: string, now?: number): void => record('clicks', id, 1, now)
export const recordRefresh = (id: string, now?: number): void => record('refreshes', id, 1, now)
export const recordScroll = (id: string, px: number, now?: number): void =>
	record('scroll', id, px, now)

export function bucketFor(store: StatsStore, id: string, period: Period, now = Date.now()): Bucket {
	const bucket = store[id]?.[period]
	if (period === 'all') return bucket ?? { at: now, opens: 0, clicks: 0, refreshes: 0, scroll: 0 }
	const start = periodStart(period, now)
	if (!bucket || bucket.at !== start)
		return { at: start, opens: 0, clicks: 0, refreshes: 0, scroll: 0 }
	return bucket
}

export function totalsFor(store: StatsStore, period: Period, now = Date.now()): Bucket {
	const total = { at: periodStart(period, now), opens: 0, clicks: 0, refreshes: 0, scroll: 0 }
	let earliest = now
	for (const id of Object.keys(store)) {
		const bucket = bucketFor(store, id, period, now)
		total.opens += bucket.opens
		total.clicks += bucket.clicks
		total.refreshes += bucket.refreshes
		total.scroll += bucket.scroll
		earliest = Math.min(earliest, bucket.at)
	}
	if (period === 'all') total.at = earliest
	return total
}

export function elapsedDays(bucket: Bucket, now = Date.now()): number {
	return Math.max(1, Math.ceil((now - bucket.at) / DAY))
}

export function readStats(): StatsStore {
	return load()
}
