import { expect, it } from 'vitest'
import { requiredElement } from './required.ts'
import { picker, settings } from './source-list-fixture.ts'

function tracked() {
	const result = picker(false)
	result.source.render(settings)
	document.body.append(...result.source.nodes)
	return result
}

function pointer(node: Element, type: string, x: number, y: number, pointerId = 1): void {
	node.dispatchEvent(
		new PointerEvent(type, {
			clientX: x,
			clientY: y,
			pointerId,
			isPrimary: true,
			bubbles: true,
		})
	)
}

const checked = (source: ReturnType<typeof tracked>['source']): boolean | undefined =>
	source.nodes[0].querySelector<HTMLInputElement>('.src[data-id="hn"] .check')?.checked

it('uses native checkbox activation and selects only when checked', () => {
	const { onChange, onEnable, source } = tracked()
	const check = requiredElement<HTMLInputElement>('.src[data-id="github"] .check', source.nodes[0])
	check.click()
	expect(check.checked).toBe(true)
	expect(onChange).toHaveBeenCalledTimes(1)
	expect(onEnable.mock.calls).toEqual([['github']])
	check.click()
	expect(check.checked).toBe(false)
	expect(onChange).toHaveBeenCalledTimes(2)
	expect(onEnable).toHaveBeenCalledTimes(1)
})

it('toggles once on a clean pointer tap', () => {
	const { onChange, source } = tracked()
	const row = source.nodes[0].querySelector<HTMLElement>('.src[data-id="hn"]')
	const name = row?.querySelector('.src-name') as Element
	pointer(name, 'pointerdown', 10, 10)
	pointer(name, 'pointerup', 10, 10)
	expect(checked(source)).toBe(false)
	expect(onChange).toHaveBeenCalledTimes(1)
})

it('does not toggle when the pointer moved past the slop', () => {
	const { onChange, source } = tracked()
	const name = source.nodes[0].querySelector('.src[data-id="hn"] .src-name') as Element
	pointer(name, 'pointerdown', 10, 10)
	pointer(name, 'pointermove', 40, 10)
	pointer(name, 'pointerup', 40, 10)
	expect(checked(source)).toBe(true)
	expect(onChange).not.toHaveBeenCalled()
})

it('toggles once when iOS cancels an unmoved tap', () => {
	const { onChange, source } = tracked()
	const name = source.nodes[0].querySelector('.src[data-id="hn"] .src-name') as Element
	pointer(name, 'pointerdown', 10, 10)
	pointer(name, 'pointercancel', 10, 10)
	pointer(name, 'pointerup', 10, 10)
	expect(checked(source)).toBe(false)
	expect(onChange).toHaveBeenCalledTimes(1)
})

it('does not toggle a canceled pointer that moved', () => {
	const { onChange, source } = tracked()
	const name = source.nodes[0].querySelector('.src[data-id="hn"] .src-name') as Element
	pointer(name, 'pointerdown', 10, 10)
	pointer(name, 'pointermove', 40, 10)
	pointer(name, 'pointercancel', 40, 10)
	expect(checked(source)).toBe(true)
	expect(onChange).not.toHaveBeenCalled()
})

it('does not double toggle when the synthesized click arrives', () => {
	const { onChange, source } = tracked()
	const name = source.nodes[0].querySelector('.src[data-id="hn"] .src-name') as Element
	pointer(name, 'pointerdown', 10, 10)
	pointer(name, 'pointerup', 10, 10)
	name.dispatchEvent(new MouseEvent('click', { detail: 1, bubbles: true, cancelable: true }))
	expect(checked(source)).toBe(false)
	expect(onChange).toHaveBeenCalledTimes(1)
})

it('toggles on keyboard activation', () => {
	const { onChange, source } = tracked()
	const check = source.nodes[0].querySelector<HTMLInputElement>('.src[data-id="hn"] .check')
	check?.dispatchEvent(new MouseEvent('click', { detail: 0, bubbles: true, cancelable: true }))
	expect(checked(source)).toBe(false)
	expect(onChange).toHaveBeenCalledTimes(1)
})

it('leaves reorder handle taps alone', () => {
	const { onChange, source } = tracked()
	const handle = source.nodes[0].querySelector('.src[data-id="hn"] .handle') as Element
	pointer(handle, 'pointerdown', 10, 10)
	pointer(handle, 'pointerup', 10, 10)
	expect(checked(source)).toBe(true)
	expect(onChange).not.toHaveBeenCalled()
})

it('does not toggle or start a reorder from the blocklist button', () => {
	const { onChange, source } = tracked()
	const filter = source.nodes[0].querySelector('.src[data-id="hn"] .src-filter') as Element
	pointer(filter, 'pointerdown', 10, 10)
	pointer(filter, 'pointermove', 10, 15)
	pointer(filter, 'pointerup', 10, 15)
	filter.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
	expect(source.nodes[0].classList.contains('is-sorting')).toBe(false)
	expect(checked(source)).toBe(true)
	expect(source.read().map(({ id }) => id)).toEqual(['hn', 'github'])
	expect(onChange).not.toHaveBeenCalled()
})

it.each(['pointerup', 'pointercancel'])(
	'ignores %s retargeted from a filter icon to the source row',
	(ending) => {
		const { source, onChange, onEnable } = tracked()
		const row = requiredElement('.src[data-id="github"]', source.nodes[0])
		const filter = requiredElement('.src-filter', row)
		const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
		filter.append(icon)
		pointer(icon, 'pointerdown', 10, 10)
		pointer(row, ending, 10, 10)
		row.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1, cancelable: true }))
		expect(source.read()).toEqual(settings)
		expect(onChange).not.toHaveBeenCalled()
		expect(onEnable).not.toHaveBeenCalled()
	}
)

it('requires the press and release to belong to the same source checkbox', () => {
	const { source, onChange } = tracked()
	const name = requiredElement('.src[data-id="hn"] .src-name', source.nodes[0])
	const other = requiredElement('.src[data-id="github"]', source.nodes[0])
	pointer(name, 'pointerdown', 10, 10)
	pointer(other, 'pointerup', 10, 10)
	expect(source.read()).toEqual(settings)
	expect(onChange).not.toHaveBeenCalled()
})

it('ignores a different pointer without losing the original tap', () => {
	const { source, onChange } = tracked()
	const row = requiredElement('.src[data-id="hn"]', source.nodes[0])
	const name = requiredElement('.src-name', row)
	pointer(name, 'pointerdown', 10, 10)
	pointer(name, 'pointermove', 60, 10, 2)
	pointer(row, 'pointerup', 10, 10, 2)
	expect(onChange).not.toHaveBeenCalled()
	pointer(row, 'pointerup', 10, 10)
	expect(checked(source)).toBe(false)
	expect(onChange).toHaveBeenCalledTimes(1)
})
