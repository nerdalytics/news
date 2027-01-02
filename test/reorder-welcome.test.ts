import { expect, it } from 'vitest'
import { m } from '../src/i18n/index.ts'
import { requiredElement } from './required.ts'
import './welcome-fixture.ts'

it('offers the same keyboard controls in the demo and announces the drop after sorting', () => {
	const handle = requiredElement<HTMLButtonElement>('.sort-list [data-id="hn"] .handle')
	const help = document.getElementById(handle.getAttribute('aria-describedby') ?? '')
	const live = requiredElement('#order-status')
	expect(help?.textContent).toBe(m.filters.reorderKeys)
	const press = (key: string) =>
		handle.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key }))
	handle.focus()
	press('Enter')
	expect(live.textContent).toContain('Picked up Hacker News')
	press('End')
	expect(live.textContent).toBe('Hacker News, position 3 of 3')
	press(' ')
	expect(live.textContent).toBe('Dropped Hacker News at position 3 of 3.')
	expect(document.activeElement).toBe(handle)
})
