import { el } from './dom.ts'
import { edgeScroll } from './drag-scroll.ts'
import type { FrequencySelection } from './frequency-selection.ts'

interface Drag {
	id: number
	start: number
	end: number
	origin: number
	y: number
	slop: number
	before: boolean[]
	frame: number
}

function band(body: HTMLElement, rows: HTMLElement[]) {
	const outline = el('span', 'selection-band')
	outline.setAttribute('aria-hidden', 'true')
	const top = el('span', 'band-start')
	const fill = el('span', 'band-fill')
	const bottom = el('span', 'band-end')
	outline.append(top, fill, bottom)
	body.append(outline)
	return (start: number, end: number) => {
		const first = rows[Math.min(start, end)]
		const last = rows[Math.max(start, end)]
		outline.classList.toggle('is-visible', start !== end)
		if (!first || !last || start === end) return
		const y = first.offsetTop
		const stop = last.offsetTop + last.offsetHeight
		top.style.transform = `translateY(${y}px)`
		fill.style.transform = `translateY(${y + 14}px) scaleY(${stop - y - 28})`
		bottom.style.transform = `translateY(${stop - 14}px)`
	}
}

function pointerRow(rows: HTMLElement[], y: number) {
	const index = rows.findIndex((row) => row.getBoundingClientRect().bottom > y)
	return index < 0 ? rows.length - 1 : index
}

function autoScroll(body: HTMLElement, drag: Drag, update: () => void) {
	let previous = performance.now()
	function frame(now: number) {
		const delta = drag.y - drag.origin
		if (Math.abs(delta) > drag.slop) {
			const rect = body.getBoundingClientRect()
			const direction = drag.y - (rect.top + rect.height / 2)
			if (direction * delta > 0) {
				const top = body.scrollTop
				edgeScroll(body, drag.y, now - previous)
				if (body.scrollTop !== top) update()
			}
		}
		previous = now
		drag.frame = requestAnimationFrame(frame)
	}
	drag.frame = requestAnimationFrame(frame)
}

function startDrag(event: PointerEvent, rows: HTMLElement[], selection: FrequencySelection) {
	if (
		!event.isPrimary ||
		event.button ||
		event.ctrlKey ||
		event.metaKey ||
		event.altKey ||
		event.shiftKey
	)
		return
	const lane = (event.target as Element).closest('.frequency-lane')
	const row = lane?.closest<HTMLElement>('.frequency-row')
	if (!row) return
	event.preventDefault()
	const start = rows.indexOf(row)
	const before = selection.snapshot()
	row.querySelector('input')?.focus({ preventScroll: true })
	selection.preview(before, start, start)
	return {
		id: event.pointerId,
		start,
		end: start,
		before,
		frame: 0,
		y: event.clientY,
		origin: event.clientY,
		slop: event.pointerType === 'touch' ? 10 : 2,
	}
}

export function bindSelectionDrag(
	body: HTMLElement,
	selection: FrequencySelection,
	signal: AbortSignal
) {
	const rows = Array.from(body.querySelectorAll<HTMLElement>('.frequency-row'))
	const show = band(body, rows)
	let active: Drag | undefined
	let handled = false
	const update = () => {
		if (!active) return
		const index = pointerRow(rows, active.y)
		if (index === active.end) return
		active.end = index
		selection.preview(active.before, active.start, index)
		show(active.start, index)
	}
	const end = (event?: PointerEvent) => {
		if (!active || (event && active.id !== event.pointerId)) return
		const { id, before, end: last, frame } = active
		active = undefined
		cancelAnimationFrame(frame)
		show(last, last)
		if (event?.type === 'pointerup') selection.finish(before, last)
		else selection.preview(before, -1, -1)
		if (body.hasPointerCapture?.(id)) body.releasePointerCapture(id)
	}
	body.addEventListener('pointerdown', (event) => {
		if (active) return
		active = startDrag(event, rows, selection)
		handled = !!active
		if (!active) return
		body.setPointerCapture(active.id)
		autoScroll(body, active, update)
	})
	body.addEventListener('pointermove', (event) => {
		if (!active || active.id !== event.pointerId) return
		active.y = event.clientY
		update()
	})
	body.addEventListener('scroll', update)
	body.addEventListener('pointerup', end)
	body.addEventListener('pointercancel', end)
	body.addEventListener('lostpointercapture', end)
	body.addEventListener(
		'click',
		(event) => {
			if (handled && event.detail > 0) event.preventDefault()
			handled = false
		},
		true
	)
	bindCancellation(
		signal,
		() => !!active,
		() => end()
	)
}

function bindCancellation(signal: AbortSignal, active: () => boolean, cancel: () => void) {
	window.addEventListener(
		'keydown',
		(event) => {
			if (event.key !== 'Escape' || !active()) return
			event.preventDefault()
			event.stopPropagation()
			cancel()
		},
		{ capture: true, signal }
	)
	window.addEventListener('blur', cancel, { signal })
	signal.addEventListener('abort', cancel)
}
