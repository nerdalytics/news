import { DAY, SECOND } from './time'
import { CLOCK_SKEW, isRecord, isSourceId, storedJson, timestamp } from './validation'

export const READING_KEY = 'thenews:reading:v1'
export const REPORT_DAYS = 30
const HISTORY_DAYS = 90
const BITS = /^[0-3]?[0-9a-f]{1,22}$/

interface Reading {
	since: number
	published: number
	last: number
	days: string
}
interface History {
	started: number
	sources: Record<string, Reading>
}

function empty(): Reading {
	return { since: 0, published: 0, last: 0, days: '0' }
}

export function validHistory(value: unknown): value is History {
	const ceiling = Date.now() + CLOCK_SKEW
	if (
		!isRecord(value) ||
		!timestamp(value.started) ||
		value.started > ceiling ||
		!isRecord(value.sources)
	)
		return false
	return Object.entries(value.sources).every(
		([id, row]) =>
			isSourceId(id) &&
			isRecord(row) &&
			timestamp(row.since) &&
			row.since <= ceiling &&
			timestamp(row.published) &&
			row.published <= ceiling &&
			timestamp(row.last) &&
			row.last <= ceiling &&
			typeof row.days === 'string' &&
			BITS.test(row.days) &&
			// biome-ignore lint/suspicious/noBitwiseOperators: The low bit marks the last recorded reading day.
			(row.last === 0 ? row.days === '0' : (BigInt(`0x${row.days}`) & 1n) === 1n)
	)
}

function load(): History | undefined {
	try {
		const raw = storedJson(READING_KEY)
		if (validHistory(raw)) return raw
	} catch {}
	return undefined
}

function day(time: number): number {
	const d = new Date(time)
	return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY
}

function bits(row: Reading, today: number, length: number): bigint {
	const shift = today - day(row.last)
	if (shift < 0 || shift >= length) return 0n
	// biome-ignore lint/suspicious/noBitwiseOperators: Align the stored day mask with today before trimming it to the report window.
	return BigInt.asUintN(length, BigInt(`0x${row.days}`) << BigInt(shift))
}

export class ReadingHistory {
	private data: History | undefined
	private pending: number | undefined

	refresh(): void {
		const other = load()
		if (!other || !this.data || this.data.started !== other.started || this.pending === undefined) {
			this.reset()
			this.data = other
			return
		}
		for (const [id, remote] of Object.entries(other.sources)) {
			const current = this.data.sources[id]
			if (!current) {
				this.data.sources[id] = remote
				continue
			}
			current.published = Math.max(remote.published, current.published)
			const last = Math.max(remote.last, current.last)
			const today = day(last)
			current.days =
				// biome-ignore lint/suspicious/noBitwiseOperators: Combine days from both tabs, counting overlapping days once.
				(bits(current, today, HISTORY_DAYS) | bits(remote, today, HISTORY_DAYS)).toString(16)
			current.last = last
		}
	}

	private save(): void {
		this.pending ??= window.setTimeout(() => this.flush(), SECOND)
	}

	flush(): void {
		if (this.pending === undefined) return
		window.clearTimeout(this.pending)
		this.pending = undefined
		try {
			localStorage.setItem(READING_KEY, JSON.stringify(this.data))
		} catch {}
	}

	reset(): void {
		window.clearTimeout(this.pending)
		this.pending = undefined
		this.data = undefined
	}

	sync(ids: readonly string[]): void {
		const now = Date.now()
		this.data ??= load()
		if (!this.data && !ids.length) return
		this.data ??= { sources: {}, started: now }
		const { sources } = this.data
		const enabled = new Set(ids)
		for (const [id, row] of Object.entries(sources)) {
			if (row.since && !enabled.has(id)) {
				row.since = 0
				this.save()
			}
		}
		for (const id of enabled) {
			if (!isSourceId(id) || sources[id]?.since) continue
			const row = sources[id] ?? empty()
			row.since = now
			sources[id] = row
			this.save()
		}
	}

	read(id: string): void {
		const row = this.data?.sources[id]
		if (!row?.since) return
		const now = Date.now()
		// biome-ignore lint/suspicious/noBitwiseOperators: Set today’s bit without losing earlier reading days.
		row.days = (bits(row, day(now), HISTORY_DAYS) | 1n).toString(16)
		row.last = now
		this.save()
	}

	publication(id: string, time: number): void {
		const row = this.data?.sources[id]
		if (!row?.since || !timestamp(time) || time <= row.published || time > Date.now()) return
		row.published = time
		this.save()
	}

	restoreSince(previous: ReadonlyMap<string, number>): void {
		for (const [id, since] of previous) {
			const row = this.data?.sources[id]
			if (!row?.since || !since) continue
			row.since = since
			this.save()
		}
	}

	report(ids: readonly string[], length: 30 | 90 = REPORT_DAYS) {
		this.data ??= load()
		const now = Date.now()
		const today = day(now)
		const start = this.data?.started ?? now
		const unlock = new Date(start)
		unlock.setDate(unlock.getDate() + length)
		unlock.setHours(0, 0, 0, 0)
		const ready = now >= unlock.getTime()
		const entries = ids.map((id) => {
			const row = this.data?.sources[id] ?? empty()
			const days = bits(row, today, length).toString(2).replaceAll('0', '').length
			const established = !!row.since && today - day(row.since) >= length
			const age = today - day(row.published)
			const recent = row.published > 0 && age >= 0 && age < length
			const suggested = ready && days === 0 && established && recent
			return { id, days, last: row.last, since: row.since, established, recent, suggested }
		})
		return { start, unlock, ready, entries }
	}
}

export const reading = new ReadingHistory()
