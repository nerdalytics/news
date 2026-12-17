import { beforeEach, describe, expect, it } from 'vitest'
import {
	bucketFor,
	elapsedDays,
	readStats,
	record,
	recordClick,
	recordOpen,
	recordRefresh,
	recordScroll,
	totalsFor,
} from '../src/stats.ts'

const NOW = new Date(2026, 11, 11, 12, 0, 0).getTime()

beforeEach(() => {
	localStorage.clear()
})

describe('stats counters', () => {
	it('accumulates per source and per period', () => {
		recordOpen('hn', NOW)
		recordOpen('hn', NOW)
		recordClick('hn', NOW)
		recordRefresh('github', NOW)
		recordScroll('hn', 500, NOW)
		const store = readStats()
		expect(bucketFor(store, 'hn', 'day', NOW).opens).toBe(2)
		expect(bucketFor(store, 'hn', 'day', NOW).clicks).toBe(1)
		expect(bucketFor(store, 'hn', 'day', NOW).scroll).toBe(500)
		expect(bucketFor(store, 'github', 'day', NOW).refreshes).toBe(1)
		expect(bucketFor(store, 'hn', 'all', NOW).opens).toBe(2)
	})

	it('resets calendar buckets when the period rolls over', () => {
		recordOpen('hn', NOW)
		const tomorrow = NOW + 86_400_000
		recordOpen('hn', tomorrow)
		const store = readStats()
		expect(bucketFor(store, 'hn', 'day', tomorrow).opens).toBe(1)
		expect(bucketFor(store, 'hn', 'all', tomorrow).opens).toBe(2)
	})

	it('totals across sources', () => {
		recordOpen('hn', NOW)
		recordOpen('github', NOW)
		recordClick('github', NOW)
		const total = totalsFor(readStats(), 'day', NOW)
		expect(total.opens).toBe(2)
		expect(total.clicks).toBe(1)
	})

	it('averages over elapsed days with a floor of one day', () => {
		recordOpen('hn', NOW)
		const bucket = bucketFor(readStats(), 'hn', 'day', NOW)
		expect(elapsedDays(bucket, NOW)).toBe(1)
		expect(elapsedDays(bucket, NOW + 3 * 86_400_000)).toBe(4)
	})

	it('ignores zero amounts', () => {
		record('scroll', 'hn', 0, NOW)
		expect(readStats().hn).toBeUndefined()
	})
})
