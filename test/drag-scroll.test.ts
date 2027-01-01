import { expect, it } from 'vitest'
import { edgeScroll } from '../src/ui/drag-scroll.ts'

it('respects sticky controls and scales speed with frame time in both directions', () => {
	const el = document.createElement('div')
	el.getBoundingClientRect = () => new DOMRect(0, 10, 300, 128)
	el.scrollTop = 100
	edgeScroll(el, 58, 1000 / 60, 48)
	expect(el.scrollTop).toBe(86)
	edgeScroll(el, 138, 1000 / 120, 48)
	expect(el.scrollTop).toBe(93)
	edgeScroll(el, 98, 16, 48)
	edgeScroll(el, 20, 16, 138)
	expect(el.scrollTop).toBe(93)
})
