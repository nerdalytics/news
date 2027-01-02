import { afterEach, vi } from 'vitest'
import type { SwipeAction, SwipeSettings } from '../src/ui/gestures.ts'
import { enableSwipe } from '../src/ui/swipe.ts'

afterEach(() => {
	vi.useRealTimers()
	vi.restoreAllMocks()
	document.body.replaceChildren()
})

export function feed(
	settings: SwipeSettings,
	applies: (row: HTMLElement, action: SwipeAction) => boolean = () => true
) {
	vi.useFakeTimers()
	const root = document.createElement('main')
	const column = document.createElement('section')
	column.className = 'column'
	column.style.padding = '0px 12px'
	const row = document.createElement('article')
	row.className = 'item'
	row.dataset.url = 'https://example.org'
	const link = document.createElement('a')
	row.append(link)
	column.append(row)
	root.append(column)
	document.body.append(root)
	const capture = vi.fn()
	row.setPointerCapture = capture
	const onAction = vi.fn()
	enableSwipe({ root, settings: () => settings, applies, label: (_, action) => action, onAction })
	const pointer = (type: string, dx = 0, options: PointerEventInit = {}) =>
		link.dispatchEvent(
			new PointerEvent(type, {
				bubbles: true,
				isPrimary: true,
				pointerId: 7,
				clientX: 250 + dx,
				clientY: 100,
				...options,
			})
		)
	const click = (detail = 1) =>
		link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail }))
	const hint = () => root.querySelector('.swipe-hint.is-visible')?.textContent
	return { root, row, link, pointer, click, capture, onAction, hint }
}
