import { afterEach, expect, it, vi } from 'vitest'
import { m } from '../src/i18n/index.ts'
import { bindReorderKeys, reorderHandle } from '../src/ui/reorder-keys.ts'
import { createSourceList } from '../src/ui/source-list.ts'
import { requiredElement } from './required.ts'

afterEach(() => {
	document.body.replaceChildren()
})

function press(handle: HTMLElement, key: string, init?: KeyboardEventInit) {
	const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key, ...init })
	handle.dispatchEvent(event)
	return event.defaultPrevented
}

function setup(grouped = false) {
	const onChange = vi.fn()
	const onActive = vi.fn()
	const refresh = vi.fn()
	const scroller = document.createElement('div')
	const source = createSourceList({ scroller, grouped, onChange, onActive, refresh })
	const [list, , live] = source.nodes
	scroller.append(...source.nodes)
	document.body.append(scroller)
	const items = ['hn', 'github', 'lobsters', 'tnw'].map((id) => ({ id, enabled: id !== 'github' }))
	source.render(items)
	const handle = requiredElement<HTMLButtonElement>('[data-id="hn"] .handle', list)
	const ids = () => source.read().map(({ id }) => id)
	handle.focus()
	return { list, source, handle, live, ids, items, onChange, onActive, refresh }
}

it('describes the handle and announces pickup, each move and the final position', () => {
	const { list, handle, live, ids, onChange, onActive, items } = setup()
	expect(list.getAttribute('aria-label')).toBe(m.common.sources)
	expect(handle.getAttribute('aria-pressed')).toBe('false')
	expect(handle.getAttribute('aria-label')).toBe('Move Hacker News')
	const help = document.getElementById(handle.getAttribute('aria-describedby') ?? '')
	expect(help?.textContent).toBe(m.filters.reorderKeys)
	expect(live.getAttribute('aria-live')).toBe('polite')
	expect(press(handle, ' ')).toBe(true)
	expect(handle.getAttribute('aria-pressed')).toBe('true')
	expect(list.classList.contains('is-sorting')).toBe(true)
	expect(onActive).toHaveBeenLastCalledWith('hn')
	expect(live.textContent).toContain('Picked up Hacker News, position 1 of 4')
	expect(press(handle, ' ', { repeat: true })).toBe(true)
	expect(press(handle, 'Enter', { repeat: true })).toBe(true)
	expect(handle.getAttribute('aria-pressed')).toBe('true')
	press(handle, 'ArrowDown')
	expect(live.textContent).toBe('Hacker News, position 2 of 4')
	expect(document.activeElement).toBe(handle)
	press(handle, 'End')
	expect(ids()).toEqual(['github', 'lobsters', 'tnw', 'hn'])
	expect(live.textContent).toBe('Hacker News, position 4 of 4')
	press(handle, 'ArrowDown')
	expect(live.textContent).toBe(m.filters.lastPosition)
	press(handle, 'ArrowUp')
	expect(live.textContent).toBe('Hacker News, position 3 of 4')
	expect(onChange).not.toHaveBeenCalled()
	expect(press(handle, 'Enter')).toBe(true)
	expect(onChange).toHaveBeenCalledExactlyOnceWith([items[1], items[2], items[0], items[3]])
	expect(handle.getAttribute('aria-pressed')).toBe('false')
	expect(document.activeElement).toBe(handle)
	expect(list.classList.contains('is-sorting')).toBe(false)
	expect(live.textContent).toBe('Dropped Hacker News at position 3 of 4.')
	expect(onActive).toHaveBeenLastCalledWith(null)
})

it('restores the original order on Escape, consumes it, and resumes deferred updates', () => {
	const { source, list, handle, live, ids, onChange, refresh } = setup()
	const outside = vi.fn()
	list.parentElement?.addEventListener('keydown', outside)
	press(handle, 'Enter')
	press(handle, 'End')
	source.render([])
	expect(refresh).not.toHaveBeenCalled()
	outside.mockClear()
	expect(press(handle, 'Escape')).toBe(true)
	expect(outside).not.toHaveBeenCalled()
	expect(ids()).toEqual(['hn', 'github', 'lobsters', 'tnw'])
	expect(handle.getAttribute('aria-pressed')).toBe('false')
	expect(document.activeElement).toBe(handle)
	expect(onChange).not.toHaveBeenCalled()
	expect(live.textContent).toBe('Move cancelled. Hacker News is back at position 1 of 4.')
	expect(refresh).toHaveBeenCalledOnce()
	expect(press(handle, 'Escape')).toBe(false)
	expect(outside).toHaveBeenCalledOnce()
})

it('keeps the handle in view during repeated moves and after cancelling', () => {
	const { handle } = setup()
	handle.scrollIntoView = vi.fn()
	const nearest = { block: 'nearest', inline: 'nearest' }
	press(handle, 'Enter')
	press(handle, 'End')
	press(handle, 'ArrowUp')
	press(handle, 'ArrowUp', { repeat: true })
	expect(handle.scrollIntoView).toHaveBeenCalledTimes(3)
	expect(handle.scrollIntoView).toHaveBeenLastCalledWith(nearest)
	press(handle, 'Escape')
	expect(handle.scrollIntoView).toHaveBeenCalledTimes(4)
	expect(handle.scrollIntoView).toHaveBeenLastCalledWith(nearest)
	expect(document.activeElement).toBe(handle)
})

it('stays inside the source group and skips unchanged drops', () => {
	const { handle, ids, live, onChange } = setup(true)
	press(handle, 'Enter')
	press(handle, 'ArrowUp')
	expect(live.textContent).toBe(m.filters.firstPosition)
	press(handle, 'End')
	expect(ids()).toEqual(['github', 'lobsters', 'hn', 'tnw'])
	press(handle, 'ArrowDown')
	expect(live.textContent).toBe(m.filters.lastPosition)
	press(handle, 'Home')
	expect(ids()).toEqual(['hn', 'github', 'lobsters', 'tnw'])
	press(handle, ' ')
	expect(onChange).not.toHaveBeenCalled()
})

it('drops on focus loss without taking focus back', () => {
	const { list, handle, ids, onChange } = setup()
	press(handle, ' ')
	press(handle, 'ArrowDown')
	const input = requiredElement('input', list)
	input.focus()
	expect(ids()).toEqual(['github', 'hn', 'lobsters', 'tnw'])
	expect(document.activeElement).toBe(input)
	expect(onChange).toHaveBeenCalledOnce()
	expect(list.classList.contains('is-sorting')).toBe(false)
})

it('keeps immediate arrow shortcuts and leaves other controls alone', () => {
	const { list, handle, ids, onChange } = setup()
	expect(press(handle, 'Home')).toBe(false)
	expect(press(handle, 'End')).toBe(false)
	expect(press(handle, 'Enter', { repeat: true })).toBe(true)
	expect(press(handle, ' ', { ctrlKey: true })).toBe(false)
	expect(press(handle, 'ArrowDown', { altKey: true })).toBe(false)
	expect(press(handle, 'ArrowDown', { metaKey: true })).toBe(false)
	expect(press(requiredElement('input', list), ' ')).toBe(false)
	expect(onChange).not.toHaveBeenCalled()
	expect(press(handle, 'ArrowDown')).toBe(true)
	expect(ids()).toEqual(['github', 'hn', 'lobsters', 'tnw'])
	expect(document.activeElement).toBe(handle)
	expect(onChange).toHaveBeenCalledOnce()
	list.classList.add('is-filtered')
	expect(press(handle, ' ')).toBe(false)
	expect(press(handle, 'ArrowDown')).toBe(false)
	expect(onChange).toHaveBeenCalledOnce()
})

it('respects custom movement limits and hands control to the pointer before a drag', () => {
	const list = document.createElement('ul')
	const onChange = vi.fn()
	const onSortEnd = vi.fn()
	const a = document.createElement('li')
	const b = document.createElement('li')
	const c = document.createElement('li')
	const handle = reorderHandle('a', 'test')
	a.append(handle)
	list.append(a, b, c)
	document.body.append(list)
	let pointer = true
	bindReorderKeys(
		list,
		{ scroller: list, constrain: (_, other) => other !== c, onChange, onSortEnd },
		() => pointer
	)
	expect(press(handle, ' ')).toBe(false)
	pointer = false
	press(handle, ' ')
	press(handle, 'End')
	press(handle, 'ArrowDown')
	expect(Array.from(list.children)).toEqual([b, a, c])
	handle.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
	expect(handle.getAttribute('aria-pressed')).toBe('false')
	expect(onChange).toHaveBeenCalledOnce()
	expect(onSortEnd).toHaveBeenCalledOnce()
})
