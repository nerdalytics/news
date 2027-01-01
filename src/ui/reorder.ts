import { rowsOf } from './source-list/rows.ts'

interface ReorderOptions {
	constrain?: (dragged: HTMLElement, other: HTMLElement) => boolean
	scroller: HTMLElement
	onMove?: (row: HTMLElement) => void
	onChange: () => void
	onSortEnd?: () => void
	onActive?: (id: string | null) => void
}

const EDGE_PX = 56
const SCROLL_STEP_PX = 10
const GLIDE_BEATS = 2
const DRAG_START_PX = 1

function rowOf(target: EventTarget | null): HTMLElement | null {
	const handle = (target as Element | null)?.closest('.handle')
	return handle?.closest<HTMLElement>('li') ?? null
}

function glide(
	child: HTMLElement,
	old: DOMRect | undefined,
	now: DOMRect | undefined,
	ms: number
): void {
	if (!old || !now) return
	const dx = old.left - now.left
	const dy = old.top - now.top
	if (dx === 0 && dy === 0) return
	child.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], {
		duration: ms,
		easing: 'ease',
	})
}

function layout(list: HTMLElement, scroller: HTMLElement) {
	const slots = new Map<HTMLElement, DOMRect>()
	let slotTop = 0
	let slotLeft = 0

	function boundsOf(child: HTMLElement): DOMRect {
		const slot = slots.get(child)
		if (!slot) return child.getBoundingClientRect()
		return new DOMRect(
			slot.left - (scroller.scrollLeft - slotLeft),
			slot.top - (scroller.scrollTop - slotTop),
			slot.width,
			slot.height
		)
	}

	function glidePush(dragged: HTMLElement, mutate: () => void): void {
		const siblings = rowsOf(list).filter((child) => child !== dragged)
		for (const child of siblings) {
			for (const animation of child.getAnimations()) animation.cancel()
		}
		const before = new Map(siblings.map((child) => [child, child.getBoundingClientRect()]))
		mutate()
		slotTop = scroller.scrollTop
		slotLeft = scroller.scrollLeft
		for (const child of siblings) slots.set(child, child.getBoundingClientRect())
		const ms =
			Number.parseFloat(getComputedStyle(list).getPropertyValue('--micro')) * 1000 * GLIDE_BEATS
		if (!(ms > 0)) return
		for (const child of siblings) glide(child, before.get(child), slots.get(child), ms)
	}

	return { boundsOf, glidePush }
}

function moveByKey(list: HTMLElement, options: ReorderOptions, event: KeyboardEvent) {
	if (list.classList.contains('is-filtered')) return
	const target = rowOf(event.target)
	if (!target) return
	const step = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0
	if (step === 0) return
	const rows = rowsOf(list)
	const sibling = rows[rows.indexOf(target) + step]
	if (!sibling || options.constrain?.(target, sibling) === false) return
	event.preventDefault()
	const { glidePush } = layout(list, options.scroller)
	if (step < 0) glidePush(target, () => sibling.before(target))
	else glidePush(target, () => sibling.after(target))
	target.querySelector<HTMLElement>('.handle')?.focus()
	options.onMove?.(target)
	options.onChange()
}

interface Drag {
	pointerId: number
	row: HTMLElement
	originX: number
	originY: number
	downY: number
	x: number
	y: number
	moved: boolean
	started: boolean
	frame: number
	layout: ReturnType<typeof layout>
}

function startDrag(
	list: HTMLElement,
	options: ReorderOptions,
	row: HTMLElement,
	event: PointerEvent
): Drag {
	return {
		row,
		pointerId: event.pointerId,
		originX: event.clientX,
		originY: event.clientY + options.scroller.scrollTop,
		downY: event.clientY,
		x: event.clientX,
		y: event.clientY,
		moved: false,
		started: false,
		frame: 0,
		layout: layout(list, options.scroller),
	}
}

function rowUnderPointer(rows: HTMLElement[], drag: Drag) {
	for (const child of rows) {
		if (child === drag.row) continue
		const bounds = drag.layout.boundsOf(child)
		if (
			drag.x >= bounds.left &&
			drag.x <= bounds.right &&
			drag.y >= bounds.top &&
			drag.y <= bounds.bottom
		)
			return child
	}
	return null
}

function swapWhileOver(list: HTMLElement, options: ReorderOptions, drag: Drag): void {
	const { row } = drag
	for (let guard = list.children.length; guard > 0; guard -= 1) {
		const rows = rowsOf(list)
		const hit = rowUnderPointer(rows, drag)
		if (!hit || options.constrain?.(row, hit) === false) break
		const rect = row.getBoundingClientRect()
		const ref = rows.indexOf(row) > rows.indexOf(hit) ? hit : hit.nextElementSibling
		if (ref === row) break
		drag.layout.glidePush(row, () => list.insertBefore(row, ref))
		drag.moved = true
		options.onMove?.(row)
		const placed = row.getBoundingClientRect()
		drag.originX += placed.left - rect.left
		drag.originY += placed.top - rect.top
	}
}

function place(drag: Drag, scroller: HTMLElement): void {
	const x = drag.x - drag.originX
	const y = drag.y + scroller.scrollTop - drag.originY
	drag.row.style.transform = `translate(${x}px, ${y}px)`
}

function startAutoScroll(drag: Drag, scroller: HTMLElement): void {
	function scroll() {
		const bounds = scroller.getBoundingClientRect()
		if (drag.y < bounds.top + EDGE_PX) scroller.scrollTop -= SCROLL_STEP_PX
		else if (drag.y > bounds.bottom - EDGE_PX) scroller.scrollTop += SCROLL_STEP_PX
		place(drag, scroller)
		drag.frame = requestAnimationFrame(scroll)
	}
	drag.frame = requestAnimationFrame(scroll)
}

function moveDrag(
	list: HTMLElement,
	options: ReorderOptions,
	drag: Drag,
	event: PointerEvent
): void {
	drag.x = event.clientX
	drag.y = event.clientY
	if (!drag.started) {
		if (Math.hypot(drag.x - drag.originX, drag.y - drag.downY) < DRAG_START_PX) return
		drag.started = true
		drag.row.classList.add('is-dragging')
		list.classList.add('is-sorting')
		startAutoScroll(drag, options.scroller)
		options.onActive?.(drag.row.dataset.id ?? null)
	}
	swapWhileOver(list, options, drag)
	place(drag, options.scroller)
}

export function enableReorder(list: HTMLElement, options: ReorderOptions): void {
	let drag: Drag | undefined
	function finish(event: PointerEvent): void {
		if (!drag || drag.pointerId !== event.pointerId) return
		if (drag.started) {
			cancelAnimationFrame(drag.frame)
			drag.row.style.transform = ''
			drag.row.classList.remove('is-dragging')
			list.classList.remove('is-sorting')
		}
		const { moved } = drag
		drag = undefined
		if (moved) options.onChange()
		options.onActive?.(null)
		options.onSortEnd?.()
	}

	list.addEventListener('pointerdown', (event) => {
		if (drag || list.classList.contains('is-filtered')) return
		const target = rowOf(event.target)
		if (!target || event.button !== 0) return
		event.preventDefault()
		list.setPointerCapture(event.pointerId)
		drag = startDrag(list, options, target, event)
	})
	list.addEventListener('pointermove', (event) => {
		if (drag && drag.pointerId === event.pointerId) moveDrag(list, options, drag, event)
	})
	list.addEventListener('pointerup', finish)
	list.addEventListener('pointercancel', finish)
	list.addEventListener('lostpointercapture', finish)
	list.addEventListener('keydown', (event) => moveByKey(list, options, event))
}
