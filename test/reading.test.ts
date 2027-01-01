import { expect, it, vi } from 'vitest'
import { READING_KEY, ReadingHistory, validHistory } from '../src/reading/source-history.ts'
import { recordClick, recordOpen, recordRefresh, recordScroll } from '../src/stats.ts'
import { DAY, MINUTE } from '../src/time.ts'

import { now } from './reading-clock.ts'

it('starts at zero regardless of older statistics and waits 30 days before suggesting changes', () => {
	const ids = ['hn', 'github', 'wired', 'upwind', 'heise', 'slashdot']
	recordScroll('hn', 50, now - 2 * DAY)
	recordClick('github', now - 4 * DAY)
	recordRefresh('wired', now - 2 * DAY)
	recordOpen('upwind', now - 2 * DAY)
	recordOpen('heise', now)
	const log = new ReadingHistory()
	log.sync(ids)
	for (const id of ids) log.publication(id, now - DAY)
	const report = log.report(ids)
	expect(report.ready).toBe(false)
	expect(report.unlock).toEqual(new Date(2027, 0, 10))

	expect(report.entries.every((r) => r.days === 0)).toBe(true)
	expect(report.entries.some((r) => r.suggested)).toBe(false)
	log.read('wired')
	vi.setSystemTime(new Date(2027, 0, 9, 23, 59))
	expect(log.report(ids).ready).toBe(false)
	expect(
		log
			.report(ids)
			.entries.filter((r) => r.days > 0)
			.map((r) => r.id)
	).toEqual(['wired'])
	log.flush()
	expect(new ReadingHistory().report(ids)).toEqual(log.report(ids))
})

it('protects quiet feeds and new or re-enabled sources after tracking begins', () => {
	recordClick('hn', now - DAY)
	const log = new ReadingHistory()
	log.sync(['hn', 'github', 'wired'])
	log.publication('github', now)
	log.publication('wired', now + DAY * 10)
	log.sync(['hn', 'github'])
	vi.setSystemTime(now + 30 * DAY)
	const ids = ['hn', 'github', 'wired', 'upwind']
	log.sync(ids)
	log.publication('wired', Date.now())
	log.publication('upwind', Date.now())
	log.publication('hn', Date.now())
	expect(log.report(ids).ready).toBe(true)
	expect(
		log
			.report(ids)
			.entries.filter((r) => r.suggested)
			.map((r) => r.id)
	).toEqual(['hn'])
})

it('counts local days once, keeps the latest time and rolls at midnight across 30 and 90 days', () => {
	const start = new Date(2026, 9, 24, 23, 59).getTime()
	vi.setSystemTime(start)
	const log = new ReadingHistory()
	log.sync(['hn'])
	log.read('hn')
	vi.setSystemTime(start + 20_000)
	log.read('hn')
	expect(log.report(['hn']).entries[0]).toMatchObject({ days: 1, last: start + 20_000 })
	vi.setSystemTime(start + 60_000)
	log.read('hn')
	expect(log.report(['hn']).entries[0]?.days).toBe(2)
	vi.setSystemTime(new Date(2026, 10, 23, 0, 1))
	expect(log.report(['hn']).entries[0]?.days).toBe(1)
	vi.setSystemTime(new Date(2026, 10, 24, 0, 1))
	expect(log.report(['hn']).entries[0]?.days).toBe(0)
	expect(log.report(['hn'], 90).entries[0]?.days).toBe(2)
	vi.setSystemTime(start + 95 * DAY)
	log.read('hn')
	expect(log.report(['hn'], 90).entries[0]?.days).toBe(1)
})

it('accepts a complete 90-day history and rejects each invalid field in isolation', () => {
	const latest = now + 5 * MINUTE
	const row = { since: latest, last: latest, published: latest, days: `3${'f'.repeat(22)}` }
	const history = { started: latest, sources: { hn: row } }
	expect(validHistory(history)).toBe(true)
	expect(validHistory({ ...history, sources: { hn: row, wired: { ...row, days: '2' } } })).toBe(
		false
	)
	expect(validHistory({ ...history, started: latest + 1 })).toBe(false)
	expect(validHistory({ ...history, started: -1 })).toBe(false)
	expect(validHistory({ ...history, sources: [] })).toBe(false)
	expect(validHistory({ ...history, sources: { constructor: row } })).toBe(false)
	expect(validHistory({ ...history, sources: { hn: null } })).toBe(false)
	for (const key of ['since', 'last', 'published']) {
		for (const value of [-1, latest + 1]) {
			expect(validHistory({ ...history, sources: { hn: { ...row, [key]: value } } })).toBe(false)
		}
	}
	for (const days of [1, '', 'not hex', '0', '2', '1z', `4${'f'.repeat(22)}`]) {
		expect(validHistory({ ...history, sources: { hn: { ...row, days } } })).toBe(false)
	}
	const unread = { ...row, last: 0 }
	expect(validHistory({ ...history, sources: { hn: unread } })).toBe(false)
	expect(validHistory({ ...history, sources: { hn: { ...unread, days: '0' } } })).toBe(true)
})

it('unlocks at local midnight and suggests only sources publishing inside the window', () => {
	const log = new ReadingHistory()
	const ids = ['active', 'stale', 'quiet', 'read']
	log.sync(ids)
	log.publication('stale', now)
	log.publication('quiet', now + DAY)
	vi.setSystemTime(now + DAY)
	log.publication('active', Date.now())
	log.publication('active', now)
	log.publication('read', Date.now())
	log.read('read')
	vi.setSystemTime(new Date(2027, 0, 10))
	const report = log.report(ids)
	expect(report.ready).toBe(true)
	expect(report.entries.map((r) => [r.id, r.recent, r.suggested])).toEqual([
		['active', true, true],
		['stale', false, false],
		['quiet', false, false],
		['read', true, false],
	])
})

it('retains the original review date after undoing a source removal', () => {
	const log = new ReadingHistory()
	log.sync(['hn'])
	log.sync([])
	log.read('hn')
	vi.setSystemTime(now + 31 * DAY)
	log.sync(['hn'])
	log.publication('hn', Date.now())
	expect(log.report(['hn']).entries[0]).toMatchObject({
		days: 0,
		suggested: false,
		since: Date.now(),
	})
	log.restoreSince(new Map([['hn', now]]))
	log.flush()
	expect(new ReadingHistory().report(['hn']).entries[0]).toMatchObject({
		since: now,
		suggested: true,
	})
})

it('replaces truncated history with only the visits recorded since recovery', () => {
	localStorage.setItem(READING_KEY, '{"sources":')
	const history = new ReadingHistory()
	history.sync(['hn', 'wired'])
	history.read('wired')
	history.flush()
	expect(new ReadingHistory().report(['hn', 'wired']).entries).toEqual(
		expect.arrayContaining([
			expect.objectContaining({ id: 'hn', days: 0 }),
			expect.objectContaining({ id: 'wired', days: 1, last: now }),
		])
	)
})

it('batches updates, tolerates invalid input and keeps tracking with blocked storage', () => {
	localStorage.setItem(READING_KEY, '{"started":4,"sources":{"constructor":{}}}')

	const log = new ReadingHistory()
	const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
		throw Error('Storage disabled')
	})
	log.sync(['hn'])
	log.read('hn')
	log.read('hn')
	log.read('__proto__')
	expect(write).not.toHaveBeenCalled()
	vi.advanceTimersByTime(999)
	expect(write).not.toHaveBeenCalled()
	vi.advanceTimersByTime(1)
	expect(write).toHaveBeenCalledTimes(1)
	expect(log.report(['hn']).entries[0]?.days).toBe(1)
})
