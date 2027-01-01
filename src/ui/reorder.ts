import { m } from '../i18n/index.ts'
import { prefersReducedMotion } from './dom.ts'
import { edgeScroll } from './drag-scroll.ts'
import { announceReorder, bindReorderKeys } from './reorder-keys.ts'
import { reorderLayout } from './reorder-layout.ts'

export interface ReorderOptions {
	constrain?: (dragged: HTMLElement, other: HTMLElement) => boolean
	scroller: HTMLElement
	live?: HTMLElement
	onMove?: (row: HTMLElement) => void
	onPreview?: (rows: HTMLElement[], row: HTMLElement) => void
	onChange: () => void
	onSortEnd?: () => void
	onActive?: (id: string | null) => void
}

interface Drag {
	start: PointerEvent
	row: HTMLElement
	handle: HTMLElement
	x: number
	y: number
	frame: number
	top: number
	left: number
	layout?: ReturnType<typeof reorderLayout>
}

function position(drag: Drag, options: ReorderOptions) {
	const { scroller } = options
	const dx = drag.x - drag.start.clientX + scroller.scrollLeft - drag.left
	const dy = drag.y - drag.start.clientY + scroller.scrollTop - drag.top
	const layout = drag.layout
	if (!layout) return
	const proposal = layout.preview(layout.target(drag.x, drag.y), options.constrain)
	drag.row.style.transform = `translate(${dx}px, ${dy}px)`
	if (proposal) options.onPreview?.(proposal, drag.row)
}

function startAutoScroll(drag: Drag, options: ReorderOptions, cancel: () => void) {
	const { scroller } = options
	const header = scroller.querySelector<HTMLElement>(':scope > .src-search-wrap')
	let lastTime = performance.now()
	let lastScroll = scroller.scrollTop
	function scroll(now: number) {
		if (!drag.row.isConnected) return cancel()
		edgeScroll(scroller, drag.y, Math.max(0, now - lastTime), header?.offsetHeight)
		lastTime = now
		if (scroller.scrollTop !== lastScroll) {
			lastScroll = scroller.scrollTop
			position(drag, options)
		}
		drag.frame = requestAnimationFrame(scroll)
	}
	drag.frame = requestAnimationFrame(scroll)
}

function move(list: HTMLElement, drag: Drag, options: ReorderOptions, cancel: () => void) {
	if (!drag.layout) {
		const { clientX, clientY, pointerType } = drag.start
		if (Math.hypot(drag.x - clientX, drag.y - clientY) < (pointerType === 'touch' ? 10 : 3)) return
		drag.layout = reorderLayout(list, drag.row, options.scroller)
		drag.row.classList.add('is-dragging')
		list.classList.add('is-sorting')
		options.onActive?.(drag.row.dataset.id ?? null)
		startAutoScroll(drag, options, cancel)
	}
	position(drag, options)
}

function land(row: HTMLElement, previous: DOMRect) {
	if (!row.animate || prefersReducedMotion()) return
	const box = row.getBoundingClientRect()
	const transform = `translate(${previous.left - box.left}px, ${previous.top - box.top}px)`
	row.animate([{ transform }, { transform: 'none' }], {
		duration: 250,
		easing: 'cubic-bezier(0.23,1,0.32,1)',
	})
}

function settle(list: HTMLElement, drag: Drag, options: ReorderOptions, commit: boolean) {
	const { row, handle, layout } = drag
	if (!layout) return
	cancelAnimationFrame(drag.frame)
	if (commit) position(drag, options)
	const focused = handle === document.activeElement
	const previous = row.getBoundingClientRect()
	row.classList.remove('is-dragging')
	list.classList.remove('is-sorting')
	const changed = layout.finish(commit)
	if (focused) handle.focus({ preventScroll: true })
	land(row, previous)
	if (changed) options.onChange()
	announceReorder(options.live, row, commit ? m.filters.dropped : m.filters.cancelled)
	options.onActive?.(null)
	options.onSortEnd?.()
}

function begin(list: HTMLElement, start: PointerEvent, scroller: HTMLElement): Drag | undefined {
	if (start.button !== 0 || list.classList.contains('is-filtered')) return
	const handle = (start.target as Element).closest<HTMLElement>('.handle')
	const row = handle?.closest('li')
	if (!handle || !row) return
	start.preventDefault()
	list.setPointerCapture(start.pointerId)
	return {
		start,
		row,
		handle,
		x: start.clientX,
		y: start.clientY,
		frame: 0,
		top: scroller.scrollTop,
		left: scroller.scrollLeft,
	}
}

export function enableReorder(list: HTMLElement, options: ReorderOptions): void {
	let drag: Drag | undefined
	const cancel = () => finish()
	function onEscape(event: KeyboardEvent) {
		if (event.key !== 'Escape') return
		event.preventDefault()
		event.stopPropagation()
		cancel()
	}
	function finish(event?: PointerEvent) {
		if (!drag || (event && drag.start.pointerId !== event.pointerId)) return
		const current = drag
		drag = undefined
		document.removeEventListener('keydown', onEscape, true)
		window.removeEventListener('blur', cancel)
		if (!event && list.hasPointerCapture?.(current.start.pointerId))
			list.releasePointerCapture(current.start.pointerId)
		settle(list, current, options, event?.type === 'pointerup')
	}

	list.addEventListener('pointerdown', (event) => {
		if (drag) return
		drag = begin(list, event, options.scroller)
		if (!drag) return
		document.addEventListener('keydown', onEscape, true)
		window.addEventListener('blur', cancel)
	})
	list.addEventListener('pointermove', (event) => {
		if (!drag || drag.start.pointerId !== event.pointerId) return
		drag.x = event.clientX
		drag.y = event.clientY
		move(list, drag, options, cancel)
	})
	list.addEventListener('pointerup', finish)
	list.addEventListener('pointercancel', finish)
	list.addEventListener('lostpointercapture', finish)
	bindReorderKeys(list, options, () => !!drag)
}
