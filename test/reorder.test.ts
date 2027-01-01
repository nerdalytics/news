import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableReorder } from '../src/ui/reorder.ts'
import { createSourceList } from '../src/ui/source-list.ts'
import { required } from './required.ts'

const ROW_HEIGHT = 100
const VERTICAL_SHIFT = /, ([-\d.]+)px\)/

const TWO_SOURCES = [
	{ id: 'hn', enabled: true },
	{ id: 'github', enabled: true },
]

function pointer(type: string, target: Element, x: number, y: number, pointerId = 1): void {
	target.dispatchEvent(
		new PointerEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y, pointerId })
	)
}

const tick = (): Promise<void> =>
	new Promise((resolve) => {
		setTimeout(resolve, 40)
	})

function setup() {
	const scroller = document.createElement('div')
	const list = document.createElement('ul')
	list.setPointerCapture = vi.fn()
	scroller.append(list)
	document.body.append(scroller)
	const rows = ['a', 'b', 'c'].map((id) => {
		const row = document.createElement('li')
		row.dataset.id = id
		const handle = document.createElement('button')
		handle.className = 'handle'
		row.append(handle)
		list.append(row)
		return row
	})
	const visual = new Map<HTMLElement, number>()
	const glides = new Map<HTMLElement, number>()
	const layoutTop = (row: HTMLElement): number =>
		Array.from(list.children).indexOf(row) * ROW_HEIGHT
	for (const row of rows) {
		row.getBoundingClientRect = () =>
			new DOMRect(0, visual.get(row) ?? layoutTop(row), 300, ROW_HEIGHT)
		row.getAnimations = () => []
		row.animate = ((frames: Keyframe[]) => {
			const dy = Number(VERTICAL_SHIFT.exec(String(frames[0]?.transform))?.[1] ?? 0)
			visual.set(row, layoutTop(row) + dy)
			glides.set(row, (glides.get(row) ?? 0) + 1)
			return { cancel: () => visual.delete(row) }
		}) as unknown as typeof row.animate
	}
	scroller.getBoundingClientRect = () => new DOMRect(0, 0, 300, 1000)
	const onChange = vi.fn()
	enableReorder(list, { scroller, onChange, onMove: vi.fn() })
	return {
		rows,
		list,
		glides,
		onChange,
		ids: (): string[] =>
			Array.from(list.children).map((row) => (row as HTMLElement).dataset.id ?? ''),
		down: (row: HTMLElement, x: number, y: number): void =>
			pointer('pointerdown', row.querySelector('.handle') as Element, x, y),
		move: (x: number, y: number): void => pointer('pointermove', list, x, y),
		up: (): void => pointer('pointerup', list, 0, 0),
	}
}

describe('reorder', () => {
	beforeEach(() => {
		vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '0.3s' }))
	})

	afterEach(() => {
		vi.unstubAllGlobals()
		document.body.replaceChildren()
	})

	it('keeps the drop slot while the pushed row glides', async () => {
		const { rows, down, move, up, ids, glides, onChange } = setup()
		down(required(rows[1]), 10, 150)
		move(10, 250)
		await tick()
		await tick()
		expect(ids()).toEqual(['a', 'c', 'b'])
		expect(glides.get(required(rows[2]))).toBe(1)
		up()
		expect(ids()).toEqual(['a', 'c', 'b'])
		expect(required(rows[1]).style.transform).toBe('')
		expect(onChange).toHaveBeenCalledTimes(1)
	})

	it('keeps the first pointer in control until capture is lost', () => {
		const { list, rows, down, move, ids, onChange } = setup()
		down(required(rows[0]), 10, 50)
		expect(list.setPointerCapture).toHaveBeenCalledExactlyOnceWith(1)
		pointer('pointerdown', required(rows[1]).querySelector('.handle') as Element, 10, 150, 2)
		pointer('pointermove', list, 10, 250, 2)
		expect(ids()).toEqual(['a', 'b', 'c'])
		move(10, 150)
		pointer('pointercancel', list, 10, 150, 2)
		pointer('pointerup', list, 10, 150, 2)
		expect(onChange).not.toHaveBeenCalled()
		expect(list.classList.contains('is-sorting')).toBe(true)
		pointer('lostpointercapture', list, 10, 150)
		expect(list.classList.contains('is-sorting')).toBe(false)
		expect(ids()).toEqual(['b', 'a', 'c'])
		expect(onChange).toHaveBeenCalledTimes(1)
	})

	it('moves a row with the arrow keys and glides the pushed row', () => {
		const { rows, ids, glides, onChange } = setup()
		const handle = required(rows[0]).querySelector('.handle') as Element
		handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
		expect(ids()).toEqual(['b', 'a', 'c'])
		expect(glides.get(required(rows[1]))).toBe(1)
		expect(onChange).toHaveBeenCalledTimes(1)
	})
})

const CROSS_GROUP = [
	{ id: 'hn', enabled: true },
	{ id: 'tnw', enabled: true },
]

function sourceRows(grouped: boolean, entries = TWO_SOURCES) {
	const scroller = document.createElement('div')
	scroller.getBoundingClientRect = () => new DOMRect(0, 0, 300, 1000)
	document.body.append(scroller)
	const sourceList = createSourceList({
		grouped,
		scroller,
		onChange: vi.fn(),
		refresh: vi.fn(),
	})
	scroller.append(...sourceList.nodes)
	sourceList.render(entries)
	const ul = sourceList.nodes[0]
	ul.setPointerCapture = vi.fn()
	const rows = Array.from(ul.querySelectorAll('.src')) as HTMLElement[]
	const layoutTop = (row: HTMLElement): number =>
		Array.from(ul.children)
			.filter((c) => c.classList.contains('src'))
			.indexOf(row) * 100
	rows.forEach((row) => {
		row.getBoundingClientRect = () => new DOMRect(0, layoutTop(row), 300, 100)
		row.getAnimations = () => []
	})
	const ids = (): string[] =>
		Array.from(ul.querySelectorAll('.src')).map((r) => (r as HTMLElement).dataset.id ?? '')
	return { ul, rows, ids }
}

describe('source list render during drag', () => {
	afterEach(() => {
		document.body.replaceChildren()
	})

	it('defers a re-render until the drag ends so the dragged row stays connected', () => {
		const scroller = document.createElement('div')
		scroller.getBoundingClientRect = () => new DOMRect(0, 0, 300, 1000)
		document.body.append(scroller)
		const refresh = vi.fn()
		const sourceList = createSourceList({ grouped: false, scroller, onChange: vi.fn(), refresh })
		scroller.append(...sourceList.nodes)
		sourceList.render(TWO_SOURCES)
		const ul = sourceList.nodes[0]
		ul.setPointerCapture = vi.fn()
		const dragged = ul.querySelector('.src[data-id="hn"]') as HTMLElement
		const handle = dragged.querySelector('.handle') as HTMLElement
		pointer('pointerdown', handle, 10, 50)
		expect(ul.classList.contains('is-sorting')).toBe(false)
		pointer('pointermove', ul, 12, 52)
		expect(ul.classList.contains('is-sorting')).toBe(true)
		sourceList.render(TWO_SOURCES)
		expect(ul.querySelector('.src[data-id="hn"]')).toBe(dragged)
		expect(dragged.isConnected).toBe(true)
		expect(refresh).not.toHaveBeenCalled()
		pointer('pointerup', ul, 0, 0)
		expect(refresh).toHaveBeenCalledTimes(1)
	})

	it('drags a source across groups in a flat list', () => {
		const { ul, rows, ids } = sourceRows(false, CROSS_GROUP)
		pointer('pointerdown', required(rows[0]).querySelector('.handle') as Element, 150, 50)
		pointer('pointermove', ul, 150, 150)
		expect(ids()).toEqual(['tnw', 'hn'])
		pointer('pointerup', ul, 0, 0)
	})

	it('keeps a source inside its group in a grouped list', () => {
		const { ul, rows, ids } = sourceRows(true, CROSS_GROUP)
		pointer('pointerdown', required(rows[0]).querySelector('.handle') as Element, 150, 50)
		pointer('pointermove', ul, 150, 150)
		expect(ids()).toEqual(['hn', 'tnw'])
		pointer('pointerup', ul, 0, 0)
	})

	it('swaps a row forward and back', () => {
		const { ul, rows, ids } = sourceRows(false)
		pointer('pointerdown', required(rows[0]).querySelector('.handle') as Element, 150, 50)
		pointer('pointermove', ul, 150, 150)
		expect(ids()).toEqual(['github', 'hn'])
		pointer('pointerup', ul, 0, 0)
		pointer('pointerdown', required(rows[0]).querySelector('.handle') as Element, 150, 150)
		pointer('pointermove', ul, 150, 50)
		expect(ids()).toEqual(['hn', 'github'])
		pointer('pointerup', ul, 0, 0)
	})
})
