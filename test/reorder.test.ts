import { afterEach, beforeEach, expect, it, vi } from 'vitest'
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
			new DOMRect(0, (visual.get(row) ?? layoutTop(row)) - scroller.scrollTop, 300, ROW_HEIGHT)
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
		scroller,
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

beforeEach(() => {
	vi.stubGlobal('matchMedia', () => ({ matches: false }))
})

afterEach(() => {
	vi.unstubAllGlobals()
	document.body.replaceChildren()
})

it('previews a gap without touching the saved order and settles the dragged row once', async () => {
	const { rows, down, move, up, ids, glides, onChange } = setup()
	down(required(rows[1]), 10, 150)
	move(10, 250)
	await tick()
	await tick()
	expect(ids()).toEqual(['a', 'b', 'c'])
	expect(required(rows[2]).style.transform).toBe('translate(0px, -100px)')
	expect(onChange).not.toHaveBeenCalled()
	up()
	expect(ids()).toEqual(['a', 'c', 'b'])
	expect(required(rows[1]).style.transform).toBe('')
	expect(glides.get(required(rows[1]))).toBe(1)
	expect(onChange).toHaveBeenCalledTimes(1)
})

it('advances the drop target under a stationary finger while scrolling', () => {
	const { scroller, rows, down, move, up, ids, onChange } = setup()
	scroller.getBoundingClientRect = () => new DOMRect(0, 0, 300, 180)
	const frames: FrameRequestCallback[] = []
	vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => frames.push(frame))
	down(required(rows[0]), 10, 50)
	move(10, 179)
	const now = performance.now()
	for (let i = 1; i <= 3; i++) required(frames.shift())(now + i * 17)
	expect(scroller.scrollTop).toBeGreaterThan(21)
	up()
	expect(ids()).toEqual(['b', 'c', 'a'])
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
	expect(ids()).toEqual(['a', 'b', 'c'])
	expect(onChange).not.toHaveBeenCalled()
})

it('moves a row with the arrow keys without gliding', () => {
	const { rows, ids, glides, onChange } = setup()
	const handle = required(rows[0]).querySelector('.handle') as Element
	handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
	expect(ids()).toEqual(['b', 'a', 'c'])
	expect(glides.size).toBe(0)
	expect(onChange).toHaveBeenCalledTimes(1)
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
	return { ul, rows, ids, sourceList }
}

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
	pointer('pointermove', ul, 13, 52)
	expect(ul.classList.contains('is-sorting')).toBe(true)
	sourceList.render(TWO_SOURCES)
	expect(ul.querySelector('.src[data-id="hn"]')).toBe(dragged)
	expect(dragged.isConnected).toBe(true)
	expect(refresh).not.toHaveBeenCalled()
	pointer('pointerup', ul, 0, 0)
	expect(refresh).toHaveBeenCalledTimes(1)
})

it('drags a source across groups in a flat list', () => {
	const { ul, rows, ids, sourceList } = sourceRows(false, CROSS_GROUP)
	pointer('pointerdown', required(rows[0]).querySelector('.handle') as Element, 150, 50)
	pointer('pointermove', ul, 150, 150)
	expect(ids()).toEqual(['hn', 'tnw'])
	expect(sourceList.preview().map(({ id }) => id)).toEqual(['tnw', 'hn'])
	pointer('pointerup', ul, 0, 0)
	expect(ids()).toEqual(['tnw', 'hn'])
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
	pointer('pointerup', ul, 0, 0)
	expect(ids()).toEqual(['github', 'hn'])
	pointer('pointerdown', required(rows[0]).querySelector('.handle') as Element, 150, 150)
	pointer('pointermove', ul, 150, 50)
	pointer('pointerup', ul, 0, 0)
	expect(ids()).toEqual(['hn', 'github'])
})

it('waits for touch intent and lets Escape restore the original order', () => {
	const { list, rows, move, up, ids, onChange } = setup()
	const grip = required(required(rows[0]).querySelector('.handle'))
	grip.dispatchEvent(
		new PointerEvent('pointerdown', {
			bubbles: true,
			clientX: 10,
			clientY: 50,
			pointerType: 'touch',
			pointerId: 1,
		})
	)
	move(10, 59)
	expect(list.classList.contains('is-sorting')).toBe(false)
	move(10, 60)
	expect(list.classList.contains('is-sorting')).toBe(true)
	move(10, 150)
	expect(list.style.getPropertyValue('--drop-y')).toBe('100px')
	list.hasPointerCapture = () => true
	list.releasePointerCapture = vi.fn()
	document.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }))
	expect(list.classList.contains('is-sorting')).toBe(true)
	const escapeKey = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true })
	document.dispatchEvent(escapeKey)
	expect(escapeKey.defaultPrevented).toBe(true)
	expect(list.releasePointerCapture).toHaveBeenCalledWith(1)
	up()
	expect(list.style.getPropertyValue('--drop-y')).toBe('')
	expect(ids()).toEqual(['a', 'b', 'c'])
	expect(onChange).not.toHaveBeenCalled()
})

it('allows dragging in a grid with different row heights, keeps focus and skips reduced motion', () => {
	vi.stubGlobal('matchMedia', () => ({ matches: true }))
	const { rows, down, move, up, ids, glides, list } = setup()
	const first = required(rows[0])
	const grip = required(first.querySelector('button'))
	required(rows[1]).getBoundingClientRect = () => new DOMRect(320, 0, 300, 120)
	required(rows[2]).getBoundingClientRect = () => new DOMRect(0, 130, 300, 138)
	grip.focus()
	down(first, 15, 50)
	move(400, 60)
	expect(list.style.getPropertyValue('--drop-x')).toBe('320px')
	up()
	expect(ids()).toEqual(['b', 'a', 'c'])
	expect(document.activeElement).toBe(grip)
	expect(glides.size).toBe(0)
})

it('stops autoscroll when the source sheet is removed', () => {
	const { scroller, rows, down, move, onChange, list } = setup()
	const frames: FrameRequestCallback[] = []
	vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => frames.push(frame))
	down(required(rows[0]), 10, 50)
	move(10, 150)
	scroller.remove()
	required(frames.shift())(performance.now())
	expect(frames).toHaveLength(0)
	expect(list.classList.contains('is-sorting')).toBe(false)
	expect(onChange).not.toHaveBeenCalled()
})
