import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { READING_KEY, ReadingHistory, validHistory } from '../src/reading.ts'
import { recordClick, recordOpen, recordRefresh, recordScroll } from '../src/stats.ts'
import { DAY, MINUTE } from '../src/time.ts'
import { ReadingVisit } from '../src/ui/reading-visit.ts'

const now = new Date(2026, 11, 11, 12).getTime()
beforeEach(() => {
	vi.useFakeTimers()
	vi.setSystemTime(now)
	localStorage.clear()
})
afterEach(() => {
	vi.useRealTimers()
	vi.restoreAllMocks()
})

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

it('counts an uninterrupted visit after fifteen seconds without any interaction', () => {
	const read = vi.fn()
	const visit = new ReadingVisit(read)
	visit.select('hn')
	visit.visible('hn', true)
	const opened = performance.now()
	vi.advanceTimersToNextTimer()
	expect(read).toHaveBeenCalledExactlyOnceWith('hn')
	expect(performance.now() - opened).toBe(15_000)
	visit.dispose()
})

it('counts only a foreground visit with articles and discounts quick switches and dialogs', async () => {
	const read = vi.fn()
	const visit = new ReadingVisit(read)
	visit.select('hn')
	vi.advanceTimersByTime(16_000)
	visit.visible('hn', true)
	vi.advanceTimersByTime(4000)
	visit.select('github')
	visit.visible('github', true)
	vi.advanceTimersByTime(3000)
	const dialog = document.createElement('dialog')
	document.body.append(dialog)
	dialog.open = true
	await Promise.resolve()
	vi.advanceTimersByTime(30_000)
	expect(read).not.toHaveBeenCalled()
	dialog.open = false
	await Promise.resolve()
	vi.advanceTimersByTime(11_999)
	expect(read).not.toHaveBeenCalled()
	vi.advanceTimersByTime(1)
	expect(read).toHaveBeenCalledExactlyOnceWith('github')
	dialog.remove()
	visit.dispose()
})

it('requires scroll intent and actual movement for the five-second threshold', () => {
	const read = vi.fn()
	const visit = new ReadingVisit(read)
	visit.select('hn')
	visit.visible('hn', true)
	visit.scroll()
	vi.advanceTimersByTime(5000)
	expect(read).not.toHaveBeenCalled()
	window.dispatchEvent(new WheelEvent('wheel', { deltaY: 10 }))
	expect(read).not.toHaveBeenCalled()
	visit.scroll()
	vi.advanceTimersByTime(1)
	expect(read).toHaveBeenCalledExactlyOnceWith('hn')
	visit.dispose()
})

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

it('stops the clock in background tabs and measures a new visit after resuming', () => {
	const read = vi.fn()
	const visit = new ReadingVisit(read)
	const state = vi.spyOn(document, 'visibilityState', 'get')
	const switchTab = (value: DocumentVisibilityState) => {
		state.mockReturnValue(value)
		document.dispatchEvent(new Event('visibilitychange'))
	}
	visit.select('hn')
	visit.visible('hn', true)
	vi.advanceTimersByTime(14_000)
	switchTab('hidden')
	vi.advanceTimersByTime(60_000)
	expect(read).not.toHaveBeenCalled()
	switchTab('visible')
	vi.advanceTimersByTime(14_999)
	expect(read).not.toHaveBeenCalled()
	vi.advanceTimersByTime(1)
	expect(read).toHaveBeenCalledOnce()
	switchTab('hidden')
	vi.setSystemTime(now + DAY)
	switchTab('visible')
	vi.advanceTimersByTime(15_000)
	expect(read).toHaveBeenCalledTimes(2)
	visit.dispose()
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
