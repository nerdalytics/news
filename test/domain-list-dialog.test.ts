import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { getSettings, setBlocked, updateSettings } from '../src/settings.ts'
import { openDomainListDialog } from '../src/ui/domain-list-dialog.ts'
import { invokeClose } from './dialog-command.ts'

beforeEach(() => {
	localStorage.clear()
	updateSettings({ blocked: [], favorites: [] })
	HTMLDialogElement.prototype.showModal = function () {
		this.setAttribute('open', '')
	}
	HTMLDialogElement.prototype.close = function () {
		this.removeAttribute('open')
		this.dispatchEvent(new Event('close'))
	}
})

afterEach(() => {
	Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal')
	Reflect.deleteProperty(HTMLDialogElement.prototype, 'close')
	document.body.replaceChildren()
})

function remove(dialog: HTMLDialogElement, name: string): HTMLButtonElement {
	return [...dialog.querySelectorAll<HTMLButtonElement>('.domain-list-remove')].find(
		(button) => button.getAttribute('aria-label') === name
	)!
}

describe('saved domain management', () => {
	it('unblocks a hidden domain without changing favorites, source selection or blocking mode', () => {
		updateSettings({
			blocked: ['one.example', 'two.example'],
			favorites: ['one.example'],
			blockedMode: 'hide',
			sources: [{ id: 'hn', enabled: true }],
		})
		const dialog = openDomainListDialog('blocked')
		expect(dialog.querySelector('h2')?.textContent).toBe('Blocked domains')
		remove(dialog, 'Unblock one.example').click()
		expect(getSettings().blocked).toEqual(['two.example'])
		expect(getSettings().favorites).toEqual(['one.example'])
		expect(getSettings().sources).toEqual([{ id: 'hn', enabled: true }])
		expect(getSettings().blockedMode).toBe('hide')
		expect(dialog.open).toBe(true)
		expect(dialog.querySelector('[role="status"]')?.textContent).toBe('You unblocked one.example.')
		expect(document.activeElement).toBe(remove(dialog, 'Unblock two.example'))
	})

	it('preserves domains saved since opening and focuses the preceding row at the end', () => {
		updateSettings({ blocked: ['one.example', 'two.example'] })
		const dialog = openDomainListDialog('blocked')
		setBlocked('three.example', true)
		remove(dialog, 'Unblock two.example').click()
		expect(getSettings().blocked).toEqual(['one.example', 'three.example'])
		expect(document.activeElement).toBe(remove(dialog, 'Unblock three.example'))
		remove(dialog, 'Unblock three.example').click()
		expect(document.activeElement).toBe(remove(dialog, 'Unblock one.example'))
	})

	it('removes favorites independently and moves focus to Done when the list becomes empty', () => {
		updateSettings({ favorites: ['one.example'], blocked: ['one.example'] })
		const dialog = openDomainListDialog('favorites')
		remove(dialog, 'Remove one.example from favorites').click()
		expect(getSettings().favorites).toEqual([])
		expect(getSettings().blocked).toEqual(['one.example'])
		expect(dialog.querySelector<HTMLElement>('.domain-list-empty')?.hidden).toBe(false)
		expect(dialog.querySelector('.domain-list-empty')?.textContent).toBe('No favorite domains.')
		expect(dialog.querySelector<HTMLElement>('.domain-list')?.hidden).toBe(true)
		expect(dialog.querySelector('[role="status"]')?.textContent).toBe(
			'You removed one.example from favorites.'
		)
		expect(document.activeElement).toBe(dialog.querySelector('.done'))
	})

	it('offers a clear empty state and closes only its own dialog', () => {
		const parent = document.createElement('dialog')
		document.body.append(parent)
		parent.showModal()
		const dialog = openDomainListDialog('blocked')
		expect(dialog.querySelector('.domain-list-empty')?.textContent).toBe('No blocked domains.')
		expect(dialog.querySelector<HTMLElement>('.domain-list-empty')?.hidden).toBe(false)
		invokeClose(dialog.querySelector<HTMLButtonElement>('.done')!)
		expect(dialog.isConnected).toBe(false)
		expect(parent.open).toBe(true)
	})

	it('reuses an open manager and reads current saved domains on the next visit', () => {
		const first = openDomainListDialog('favorites')
		expect(openDomainListDialog('favorites')).toBe(first)
		expect(document.querySelectorAll('.domain-list-sheet')).toHaveLength(1)
		expect(document.activeElement).toBe(first.querySelector('.done'))
		first.close()
		updateSettings({ favorites: ['new.example'] })
		const next = openDomainListDialog('favorites')
		expect(next).not.toBe(first)
		expect(remove(next, 'Remove new.example from favorites')).toBeDefined()
	})
})
