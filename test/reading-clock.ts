import { afterEach, beforeEach, vi } from 'vitest'
export const now = new Date(2026, 11, 11, 12).getTime()
beforeEach(() => {
	vi.useFakeTimers()
	vi.setSystemTime(now)
	localStorage.clear()
})
afterEach(() => {
	vi.useRealTimers()
	vi.restoreAllMocks()
})
