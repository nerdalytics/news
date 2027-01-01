import type { Layout } from '../storage/settings-codecs.ts'

const COLUMN_MIN = '--column-min'
export function capacity(width: number, columnMin: number): number {
	if (!(width > 0) || !(columnMin > 0)) return 1
	return Math.max(1, Math.floor(width / columnMin))
}

export function windowStart(index: number, count: number, size: number): number {
	const last = Math.max(0, count - size)
	return Math.min(Math.max(0, index), last)
}

export function windowStep(index: number, count: number, size: number, delta: 1 | -1): number {
	const last = Math.max(0, count - size)
	const next = windowStart(index, count, size) + delta
	if (next < 0) return last
	if (next > last) return 0
	return next
}

export function measureColumns(deck: HTMLElement, layout: Layout): number {
	if (layout === 'focus') return 1

	const style = getComputedStyle(deck)
	const value = style.getPropertyValue(COLUMN_MIN)
	const columnMin = value.endsWith('px') ? Number.parseFloat(value) : Number.NaN
	const padding =
		(Number.parseFloat(style.paddingLeft) || 0) + (Number.parseFloat(style.paddingRight) || 0)
	return capacity(deck.getBoundingClientRect().width - padding, columnMin)
}

export function observeSize(deck: HTMLElement, onResize: () => void): void {
	let queued = false
	new ResizeObserver(() => {
		if (queued) return
		queued = true
		requestAnimationFrame(() => {
			queued = false
			onResize()
		})
	}).observe(deck)
}
