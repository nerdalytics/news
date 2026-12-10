import { describe, expect, it, vi } from 'vitest'
import { createSourceList } from '../src/ui/source-list'

function list() {
	return createSourceList({
		scroller: document.createElement('div'),
		onChange: () => {},
	})
}

const settings = [
	{ id: 'hn', enabled: true },
	{ id: 'github', enabled: false },
]

describe('source list reconcile', () => {
	it('keeps row nodes across re-renders so an in-flight tap survives', () => {
		const source = list()
		source.render(settings)
		const row = source.nodes[0].querySelector<HTMLElement>('.src[data-id="hn"]')
		source.render(settings)
		expect(source.nodes[0].querySelector<HTMLElement>('.src[data-id="hn"]')).toBe(row)
	})

	it('updates checked state and heat on existing rows', () => {
		const source = list()
		source.render(settings)
		source.render([
			{ id: 'hn', enabled: false },
			{ id: 'github', enabled: true },
		])
		const checks = [...source.nodes[0].querySelectorAll<HTMLInputElement>('.check')]
		expect(checks.map((check) => check.checked)).toEqual([false, true])
	})

	it('does not touch the DOM when a re-render keeps the same order', () => {
		const source = list()
		source.render(settings)
		const observer = new MutationObserver(() => {})
		observer.observe(source.nodes[0], { childList: true })
		source.render(settings)
		expect(observer.takeRecords()).toEqual([])
		observer.disconnect()
	})

	it('drops rows that leave the list and appends new ones', () => {
		const source = list()
		source.render(settings)
		source.render([
			{ id: 'github', enabled: false },
			{ id: 'devto', enabled: false },
		])
		const ids = [...source.nodes[0].querySelectorAll<HTMLElement>('.src')].map((r) => r.dataset.id)
		expect(ids).toEqual(['github', 'devto'])
	})
})

describe('row tap toggle', () => {
	function tracked() {
		const onChange = vi.fn()
		const source = createSourceList({ scroller: document.createElement('div'), onChange })
		source.render(settings)
		return { onChange, source }
	}

	it('toggles once when the row body is tapped', () => {
		const { onChange, source } = tracked()
		const row = source.nodes[0].querySelector<HTMLElement>('.src[data-id="hn"]')
		row?.querySelector('.src-name')?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
		expect(row?.querySelector<HTMLInputElement>('.check')?.checked).toBe(false)
		expect(onChange).toHaveBeenCalledTimes(1)
	})

	it('does not double toggle when the checkbox itself is clicked', () => {
		const { onChange, source } = tracked()
		const check = source.nodes[0].querySelector<HTMLInputElement>('.src[data-id="hn"] .check')
		check?.click()
		check?.dispatchEvent(new Event('change', { bubbles: true }))
		expect(check?.checked).toBe(false)
		expect(onChange).toHaveBeenCalledTimes(1)
	})

	it('leaves reorder handle taps alone', () => {
		const { onChange, source } = tracked()
		const row = source.nodes[0].querySelector<HTMLElement>('.src[data-id="hn"]')
		row?.querySelectorAll('.handle')[1]?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
		expect(row?.querySelector<HTMLInputElement>('.check')?.checked).toBe(true)
		expect(onChange).not.toHaveBeenCalled()
	})
})
