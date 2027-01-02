import { expect, it, vi } from 'vitest'
import { READING_KEY, ReadingHistory } from '../src/reading/source-history.ts'
import { DAY } from '../src/time.ts'

import { now } from './reading-clock.ts'

it('merges concurrent reading days across tabs without losing a current visit', () => {
	const first = new ReadingHistory()
	first.sync(['hn', 'github'])
	first.flush()
	const other = new ReadingHistory()
	other.sync(['hn', 'github'])
	first.sync(['hn', 'github', 'wired'])
	first.read('wired')
	first.publication('github', now)
	first.read('hn')
	first.read('github')
	first.flush()
	vi.setSystemTime(now + DAY)
	other.read('hn')
	other.refresh()
	other.flush()
	first.refresh()
	expect(first.report(['github']).entries[0]?.recent).toBe(true)
	expect(first.report(['hn', 'github', 'wired']).entries.map((e) => [e.days, e.last])).toEqual([
		[2, now + DAY],
		[1, now],
		[1, now],
	])
})

it('honors a history reset in another tab even with pending reads', () => {
	const log = new ReadingHistory()
	log.sync(['hn'])
	log.flush()
	log.read('hn')
	vi.advanceTimersByTime(600)
	localStorage.removeItem(READING_KEY)
	log.refresh()
	expect(log.report(['hn']).entries[0]).toMatchObject({ days: 0, last: 0, since: 0 })
	log.sync(['github'])
	vi.advanceTimersByTime(400)
	expect(localStorage.getItem(READING_KEY)).toBeNull()
	vi.advanceTimersByTime(600)
	expect(new ReadingHistory().report(['github']).entries[0]?.since).toBe(now + 600)
})

it('does not merge old visits into a replacement history', () => {
	const log = new ReadingHistory()
	log.sync(['hn'])
	log.read('hn')
	vi.setSystemTime(now + DAY)
	const replacement = new ReadingHistory()
	replacement.sync(['github'])
	replacement.flush()
	log.refresh()
	log.flush()
	expect(log.report(['hn', 'github']).entries.map((row) => row.since)).toEqual([0, now + DAY])
	expect(log.report(['hn']).start).toBe(now + DAY)
})

it('does not create history until a source is enabled or count days from the future', () => {
	const log = new ReadingHistory()
	log.sync([])
	vi.setSystemTime(now + DAY)
	log.sync(['hn'])
	log.read('hn')
	expect(log.report(['hn']).start).toBe(now + DAY)
	vi.setSystemTime(now + 2 * DAY)
	log.read('hn')
	log.publication('hn', Date.now())
	vi.setSystemTime(now + DAY)
	expect(log.report(['hn']).entries[0]).toMatchObject({ days: 0, recent: false })
})

it('loads a saved v1 history and discards a corrupt replacement on refresh', () => {
	const key = 'thenews:reading:v1'
	const started = now - 2 * DAY
	const row = { since: started, published: now, last: now }
	const store = (days: string) =>
		localStorage.setItem(key, JSON.stringify({ started, sources: { hn: { ...row, days } } }))
	store('5')
	const log = new ReadingHistory()
	expect(log.report(['hn']).entries[0]).toMatchObject({ days: 2, recent: true })
	store('2')
	log.refresh()
	expect(log.report(['hn']).entries[0]).toMatchObject({ days: 0, since: 0, recent: false })
})

it('adopts a removal from another tab even when the start date is unchanged', () => {
	const first = new ReadingHistory()
	first.sync(['hn', 'github'])
	first.flush()
	const other = new ReadingHistory()
	other.sync(['github'])
	other.flush()
	first.refresh()
	first.read('hn')
	first.publication('hn', now)
	first.restoreSince(new Map([['hn', now]]))
	expect(first.report(['hn']).entries[0]).toMatchObject({ since: 0, recent: false, days: 0 })
})

it('ignores events before setup and for unknown or disabled sources', () => {
	const log = new ReadingHistory()
	const write = vi.spyOn(Storage.prototype, 'setItem')
	for (const source of [undefined, 'hn']) {
		if (source) log.sync([source])
		log.flush()
		write.mockClear()
		log.read('github')
		log.publication('github', now)
		log.restoreSince(new Map([['github', now]]))
		log.flush()
		expect(write).not.toHaveBeenCalled()
	}
	log.restoreSince(new Map([['hn', 0]]))
	log.publication('hn', now - 0.5)
	log.flush()
	expect(write).not.toHaveBeenCalled()
	expect(log.report(['hn']).entries[0]).toMatchObject({ since: now, recent: false })
})

it('persists standalone publication and undo events without rewriting unchanged data', () => {
	const log = new ReadingHistory()
	log.sync(['hn'])
	log.sync([])
	log.flush()
	vi.setSystemTime(now + DAY)
	log.sync(['hn'])
	log.flush()
	log.publication('hn', Date.now())
	vi.advanceTimersByTime(1000)
	expect(new ReadingHistory().report(['hn']).entries[0]?.recent).toBe(true)
	const write = vi.spyOn(Storage.prototype, 'setItem')
	log.publication('hn', now + DAY)
	log.flush()
	expect(write).not.toHaveBeenCalled()
	log.restoreSince(new Map([['hn', now]]))
	vi.advanceTimersByTime(1000)
	expect(new ReadingHistory().report(['hn']).entries[0]?.since).toBe(now)
})

it('starts a new batching window after flushing early', () => {
	const log = new ReadingHistory()
	log.sync(['hn'])
	vi.advanceTimersByTime(500)
	log.flush()
	log.read('hn')
	vi.advanceTimersByTime(500)
	expect(new ReadingHistory().report(['hn']).entries[0]?.days).toBe(0)
	vi.advanceTimersByTime(500)
	expect(new ReadingHistory().report(['hn']).entries[0]?.days).toBe(1)
})

it('does not count a missing publication as a recent one near the epoch', () => {
	vi.setSystemTime(new Date(1970, 0, 4))
	const log = new ReadingHistory()
	log.sync(['quiet'])
	expect(log.report(['quiet']).entries[0]?.recent).toBe(false)
})
