import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

function pointer(type: string, x: number, y: number): void {
	document
		.querySelector('.debug')
		?.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, pointerId: 1, bubbles: true }))
}

beforeEach(() => {
	Element.prototype.setPointerCapture = () => {}
})

afterEach(() => {
	vi.unstubAllGlobals()
	document.querySelector('.debug')?.remove()
	vi.resetModules()
})

describe('debug panel', () => {
	it('shows only the last three lines', async () => {
		await import('../src/debug')
		const panel = document.querySelector('.debug')
		expect(panel?.textContent?.split('\n')).toHaveLength(3)
	})

	it('copies the whole log on a tap without movement', async () => {
		const writeText = vi.fn((_text: string) => Promise.resolve())
		vi.stubGlobal('navigator', { clipboard: { writeText }, userAgent: 'test' })
		await import('../src/debug')
		pointer('pointerdown', 100, 100)
		pointer('pointerup', 100, 100)
		expect(writeText).toHaveBeenCalledTimes(1)
		expect(writeText.mock.calls[0]?.[0]).toContain('TheNews debug')
	})

	it('drags instead of copying once past the slop', async () => {
		const writeText = vi.fn((_text: string) => Promise.resolve())
		vi.stubGlobal('navigator', { clipboard: { writeText }, userAgent: 'test' })
		await import('../src/debug')
		const panel = document.querySelector<HTMLElement>('.debug')
		pointer('pointerdown', 100, 100)
		pointer('pointermove', 140, 120)
		pointer('pointerup', 140, 120)
		expect(writeText).not.toHaveBeenCalled()
		expect(panel?.style.translate).toBe('40px 20px')
	})
})
