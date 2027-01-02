import { m, message } from '../i18n/index.ts'
import { el } from './dom.ts'
import type { ReorderOptions } from './reorder.ts'
import { rowsOf } from './source-list/rows.ts'

export function reorderHandle(name: string, prefix: string): HTMLButtonElement {
	const handle = el('button', 'handle')
	handle.type = 'button'
	handle.title = m.filters.drag
	handle.setAttribute('aria-label', message(m.filters.move, { name }))
	handle.setAttribute('aria-pressed', 'false')
	handle.setAttribute('aria-describedby', `${prefix}-reorder-keys`)
	return handle
}

export function announceReorder(
	live: HTMLElement | undefined,
	row: HTMLElement,
	template: string
): void {
	if (!live || !row.parentElement) return
	const rows = rowsOf(row.parentElement)
	const name = row.querySelector('.src-name')?.textContent ?? ''
	live.textContent = message(template, {
		name,
		position: rows.indexOf(row) + 1,
		total: rows.length,
	})
}

interface Pickup {
	row: HTMLElement
	handle: HTMLElement
	next: ChildNode | null
}

function destination(
	row: HTMLElement,
	key: string,
	step: number,
	constrain: ReorderOptions['constrain']
): Element | null {
	const sibling = step < 0 ? 'previousElementSibling' : 'nextElementSibling'
	let target: HTMLElement | null = null
	for (let next = row[sibling]; next instanceof HTMLElement; next = next[sibling]) {
		if (next.classList.contains('src-group') || constrain?.(row, next) === false) break
		target = next
		if (key !== 'Home' && key !== 'End') break
	}
	return target
}

class KeyboardOrder {
	private held: Pickup | undefined
	private moving = false

	constructor(
		private readonly list: HTMLElement,
		private readonly options: ReorderOptions
	) {}

	private pickUp(row: HTMLElement, handle: HTMLElement): void {
		this.held = { row, handle, next: row.nextSibling }
		this.list.classList.add('is-sorting')
		handle.setAttribute('aria-pressed', 'true')
		this.options.onActive?.(row.dataset.id ?? null)
		announceReorder(this.options.live, row, m.filters.pickedUp)
	}

	finish(cancel: boolean): void {
		if (!this.held || this.moving) return
		const { row, handle, next } = this.held
		this.held = undefined
		const changed = row.nextSibling !== next
		if (cancel && changed) {
			this.list.insertBefore(row, next)
			handle.focus()
			handle.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
		}
		handle.setAttribute('aria-pressed', 'false')
		this.list.classList.remove('is-sorting')
		if (changed && !cancel) this.options.onChange()
		announceReorder(this.options.live, row, cancel ? m.filters.cancelled : m.filters.dropped)
		this.options.onActive?.(null)
		this.options.onSortEnd?.()
	}

	private move(row: HTMLElement, handle: HTMLElement, key: string): void {
		const step = key === 'ArrowUp' || key === 'Home' ? -1 : 1
		const target = destination(row, key, step, this.options.constrain)
		if (!target) {
			if (this.options.live)
				this.options.live.textContent = step < 0 ? m.filters.firstPosition : m.filters.lastPosition
			return
		}
		this.moving = true
		this.list.insertBefore(row, step < 0 ? target : target.nextSibling)
		handle.focus()
		handle.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
		this.moving = false
		this.options.onMove?.(row)
		announceReorder(this.options.live, row, m.filters.position)
		if (!this.held) {
			this.options.onChange()
			this.options.onActive?.(null)
		}
	}

	keydown(event: KeyboardEvent): void {
		const handle = (event.target as Element).closest<HTMLElement>('.handle')
		const row = handle?.closest<HTMLElement>('li')
		if (!handle || !row) return
		const key = event.key
		if (key === ' ' || key === 'Enter') {
			event.preventDefault()
			if (event.repeat) return
			if (this.held) this.finish(false)
			else this.pickUp(row, handle)
		} else if (this.held && key === 'Escape') {
			event.preventDefault()
			event.stopPropagation()
			this.finish(true)
		} else if (
			key === 'ArrowUp' ||
			key === 'ArrowDown' ||
			(this.held && (key === 'Home' || key === 'End'))
		) {
			event.preventDefault()
			this.move(row, handle, key)
		}
	}
}

export function bindReorderKeys(
	list: HTMLElement,
	options: ReorderOptions,
	pointerActive: () => boolean
): void {
	const order = new KeyboardOrder(list, options)
	list.addEventListener('keydown', (event) => {
		if (event.altKey || event.ctrlKey || event.metaKey) return
		if (!pointerActive() && !list.classList.contains('is-filtered')) order.keydown(event)
	})
	list.addEventListener('focusout', () => order.finish(false))
	list.addEventListener('pointerdown', () => order.finish(false), { capture: true })
}
