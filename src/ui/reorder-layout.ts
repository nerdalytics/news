import { rowsOf } from './source-list/rows.ts'

interface Slot {
	row: HTMLElement
	box: DOMRect
}

function nearest(slots: Slot[], x: number, y: number): number {
	let distance = Infinity
	let target = 0
	for (const [index, { box }] of slots.entries()) {
		const dx = Math.max(box.left - x, 0, x - box.right)
		const dy = Math.max(box.top - y, 0, y - box.bottom)
		const score = dx * dx + dy * dy
		if (score < distance) {
			distance = score
			target = index
		}
	}
	return target
}

function shift(slots: Slot[], from: number, to: number) {
	const direction = Math.sign(to - from)
	for (const [index, { row, box }] of slots.entries()) {
		if (index === from) continue
		const crossed = index >= Math.min(from, to) && index <= Math.max(from, to)
		const next = crossed ? slots[index - direction]?.box : undefined
		row.style.transform = next
			? `translate(${next.left - box.left}px, ${next.top - box.top}px)`
			: ''
	}
}

function markGap(list: HTMLElement, box: DOMRect, bounds: DOMRect) {
	list.style.setProperty('--drop-x', `${box.left - bounds.left}px`)
	list.style.setProperty('--drop-y', `${box.top - bounds.top}px`)
	list.style.setProperty('--drop-width', `${box.width}px`)
}

export function reorderLayout(list: HTMLElement, row: HTMLElement, scroller: HTMLElement) {
	const rows = rowsOf(list)
	const slots = rows.map((item) => ({ row: item, box: item.getBoundingClientRect() }))
	const from = rows.indexOf(row)
	const bounds = list.getBoundingClientRect()
	const left = scroller.scrollLeft
	const top = scroller.scrollTop
	let to = from
	markGap(list, row.getBoundingClientRect(), bounds)
	return {
		target(x: number, y: number) {
			return nearest(slots, x + scroller.scrollLeft - left, y + scroller.scrollTop - top)
		},
		preview(index: number, allowed?: (a: HTMLElement, b: HTMLElement) => boolean) {
			const slot = slots[index]
			if (!slot || index === to || allowed?.(row, slot.row) === false) return
			to = index
			shift(slots, from, to)
			markGap(list, slot.box, bounds)
			const order = rows.toSpliced(from, 1)
			order.splice(to, 0, row)
			return order
		},
		finish(commit: boolean) {
			for (const item of rows) item.style.transform = ''
			for (const key of ['--drop-x', '--drop-y', '--drop-width']) list.style.removeProperty(key)
			const target = rows[to]
			if (!commit || to === from || !target) return false
			if (to > from) target.after(row)
			else target.before(row)
			return true
		},
	}
}
