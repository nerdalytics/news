import { m } from './i18n/index.ts'
import { SOURCES } from './sources/index.ts'
import { counter, isRecord, isSourceId, storedJson, timestamp } from './validation.ts'
export const WINDOWS = ['hour', 'day', 'week', 'month', 'quarter', 'year', 'all'] as const
export type Window = (typeof WINDOWS)[number]

export const WINDOW_LABELS: Record<Window, string> = {
	hour: m.time.hour,
	day: m.time.day,
	week: m.time.week,
	month: m.time.month,
	quarter: m.time.quarter,
	year: m.time.year,
	all: m.time.forever,
}

const HOUR = 3_600_000
const DAY = 24 * HOUR
const YEAR = 365 * DAY
const HALF_LIFE: Record<Window, number> = {
	hour: HOUR,
	day: DAY,
	week: 7 * DAY,
	month: YEAR / 12,
	quarter: YEAR / 4,
	year: YEAR,
	all: Number.POSITIVE_INFINITY,
}

const KEY = 'thenews:heat:v1'

interface Heat {
	at: number
	v: number[]
}

export function validHeat(value: unknown): value is Heat {
	return (
		isRecord(value) &&
		timestamp(value.at) &&
		Array.isArray(value.v) &&
		value.v.length === WINDOWS.length &&
		value.v.every(counter)
	)
}

function load(): Record<string, Heat> {
	try {
		const stored: unknown = storedJson(KEY)
		if (!isRecord(stored)) return {}
		const out: Record<string, Heat> = {}
		for (const [id, heat] of Object.entries(stored)) {
			if (isSourceId(id) && validHeat(heat)) out[id] = { at: heat.at, v: heat.v }
		}
		return out
	} catch {
		return {}
	}
}

function save(store: Record<string, Heat>): void {
	try {
		localStorage.setItem(KEY, JSON.stringify(store))
	} catch {}
}

function decay(value: number, elapsed: number, window: Window): number {
	return value * 2 ** (-Math.max(0, elapsed) / HALF_LIFE[window])
}

export const HEAT = {
	read: 1,
	scrollFull: 1,
	swipePast: -0.1,
	enable: 1,
	disable: -1,
	favorite: 0.5,
	block: -0.5,
	hide: -0.75,
} as const

export function recordHeatFor(
	sourceIds: readonly string[],
	amount: number,
	now: number = Date.now()
): void {
	if (!Number.isFinite(amount) || amount === 0) return
	const ids = sourceIds.filter(isSourceId)
	if (!ids.length) return
	const store = load()
	for (const id of ids) {
		const heat = store[id] ?? { at: now, v: WINDOWS.map(() => 0) }
		store[id] = {
			at: now,
			v: WINDOWS.map((window, i) =>
				Math.max(0, decay(heat.v[i] ?? 0, now - heat.at, window) + amount)
			),
		}
	}
	save(store)
}

export function recordHeat(sourceId: string, amount: number, now: number = Date.now()): void {
	recordHeatFor([sourceId], amount, now)
}

export function recordRead(sourceId: string, now: number = Date.now()): void {
	recordHeat(sourceId, HEAT.read, now)
}

const DEFAULT_REFRESH_HOURS = 1
const HOSTED_REFRESH_HOURS = new Map(
	SOURCES.filter((source) => source.hosted).map((source) => [
		source.id,
		source.refreshHours ?? DEFAULT_REFRESH_HOURS,
	])
)
const MIN_HOSTED_REFRESH_HOURS = Math.min(...HOSTED_REFRESH_HOURS.values())

export function cadenceFactor(sourceId: string): number {
	const hours = HOSTED_REFRESH_HOURS.get(sourceId)
	return hours === undefined ? 1 : hours / MIN_HOSTED_REFRESH_HOURS
}

export function temperatures(
	window: Window,
	now: number = Date.now()
): ReadonlyMap<string, number> {
	const index = WINDOWS.indexOf(window)
	const values = new Map<string, number>()
	for (const [id, heat] of Object.entries(load())) {
		values.set(id, decay(heat.v[index] ?? 0, now - heat.at, window) * cadenceFactor(id))
	}
	return values
}

export function temperature(sourceId: string, window: Window, now: number = Date.now()): number {
	return temperatures(window, now).get(sourceId) ?? 0
}

export function hasHeat(sourceId: string): boolean {
	return load()[sourceId] !== undefined
}

export function anyHeat(): boolean {
	return Object.keys(load()).length > 0
}

export function sortByTemperature(
	ids: readonly string[],
	window: Window,
	now: number = Date.now()
): string[] {
	const values = temperatures(window, now)
	return [...ids].sort((a, b) => (values.get(b) ?? 0) - (values.get(a) ?? 0))
}
