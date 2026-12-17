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
	vi.useRealTimers()
	vi.restoreAllMocks()
	vi.unstubAllGlobals()
	document.querySelector('.debug')?.remove()
	vi.resetModules()
})

describe('debug panel', () => {
	it('shows the last three events and copies older entries from the full log', async () => {
		const writeText = vi.fn((_text: string) => Promise.resolve())
		vi.stubGlobal('navigator', { clipboard: { writeText }, userAgent: 'test' })
		await import('../src/debug.ts')
		vi.useFakeTimers()
		const panel = document.querySelector('.debug')
		const row = document.createElement('label')
		row.className = 'src'
		row.dataset.id = 'hn'
		const check = document.createElement('input')
		check.type = 'checkbox'
		row.append(check)
		check.className = 'check'
		document.body.append(row)
		check.click()
		row.remove()
		for (const detail of [
			{ id: 'hn', ms: 14 },
			{ id: 'wired', ms: 20, error: 'offline' },
		]) {
			window.dispatchEvent(new CustomEvent('thenews:fetch', { detail }))
		}
		const latest = panel?.textContent
		expect(latest?.split('\n')).toEqual([
			expect.stringContaining('change hn prevented=false checked=true'),
			expect.stringContaining('hn loaded in 14 ms'),
			expect.stringContaining('wired failed after 20 ms: offline'),
		])
		pointer('pointerdown', 0, 0)
		pointer('pointerup', 0, 0)
		await Promise.resolve()
		const copy = writeText.mock.calls[0]?.[0]
		expect(copy).toContain('click hn')
		expect(copy).toContain(latest)
		expect(panel?.textContent).not.toBe(latest)
		vi.advanceTimersByTime(1000)
		expect(panel?.textContent).toBe(latest)
	})

	it('uses a temporary selection for copying when the Clipboard API is unavailable', async () => {
		vi.stubGlobal('navigator', { userAgent: 'test' })
		let copied = ''
		const copy = vi.fn(() => {
			copied = document.querySelector('textarea')!.value
			return true
		})
		Object.defineProperty(document, 'execCommand', { configurable: true, value: copy })
		await import('../src/debug.ts')
		vi.useFakeTimers()
		pointer('pointerdown', 100, 100)
		pointer('pointermove', 106, 108)
		pointer('pointerup', 100, 100)
		expect(copy).toHaveBeenCalledExactlyOnceWith('copy')
		expect(copied).toContain('TheNews debug')
		expect(document.querySelector('textarea')).toBeNull()
		Reflect.deleteProperty(document, 'execCommand')
	})

	it('drags instead of copying once past the slop', async () => {
		const writeText = vi.fn((_text: string) => Promise.resolve())
		vi.stubGlobal('navigator', { clipboard: { writeText }, userAgent: 'test' })
		await import('../src/debug.ts')
		const panel = document.querySelector<HTMLElement>('.debug')
		pointer('pointerdown', 100, 100)
		pointer('pointermove', 140, 120)
		pointer('pointerup', 140, 120)
		expect(writeText).not.toHaveBeenCalled()
		expect(panel?.style.translate).toBe('40px 20px')
		pointer('pointerdown', 20, 20)
		pointer('pointercancel', 20, 20)
		pointer('pointermove', 50, 20)
		pointer('pointerup', 50, 20)
		expect(panel?.style.translate).toBe('40px 20px')
		expect(writeText).not.toHaveBeenCalled()
	})
})
