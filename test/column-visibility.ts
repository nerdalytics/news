import { afterEach, beforeEach, vi } from 'vitest'
import { deleteCookie } from '../src/cookies.ts'
import type { FeedItem } from '../src/sources/types.ts'
import { FakeObserver } from './column-fixture.ts'
import { required } from './required.ts'

export const A = 'https://example.com/a'
export const B = 'https://example.com/b'
export const C = 'https://example.com/c'

beforeEach(async () => {
	localStorage.clear()
	await deleteCookie('thenews_blockedmode')
	FakeObserver.all = []
	globalThis.IntersectionObserver = FakeObserver as unknown as typeof IntersectionObserver
})

afterEach(() => {
	vi.doUnmock('../src/cache.ts')
	vi.resetModules()
	document.body.replaceChildren()
})

export async function columnWith(items: FeedItem[], sourceId = 'hn', onUnseenChange = vi.fn()) {
	vi.resetModules()
	localStorage.setItem(
		`thenews:feed:v1:${sourceId}`,
		JSON.stringify({ fetchedAt: Date.now(), items })
	)
	const { Column } = await import('../src/ui/column.ts')
	const { sourceById: byId } = await import('../src/sources/index.ts')
	return new Column(
		required(byId(sourceId)),
		() => undefined,
		() => undefined,
		onUnseenChange
	)
}

export function observer(): FakeObserver {
	return required(FakeObserver.all.at(-1))
}

export function urls(column: { el: HTMLElement }, selector: string): Array<string | undefined> {
	return [...column.el.querySelectorAll<HTMLElement>(selector)].map((row) => row.dataset.url)
}

export function unseenUrls(column: { el: HTMLElement }): Array<string | undefined> {
	return urls(column, '.item.is-unseen')
}

export function flashingUrls(column: { el: HTMLElement }): Array<string | undefined> {
	return urls(column, '.item.is-flashing')
}

export function arrivalIndices(column: { el: HTMLElement }): string[] {
	return [...column.el.querySelectorAll<HTMLElement>('.item[data-url]')].map((row) =>
		row.style.getPropertyValue('--arrival-index')
	)
}

export function entryIndices(column: { el: HTMLElement }): string[] {
	return [...column.el.querySelectorAll<HTMLElement>('.item[data-url]')].map((row) =>
		row.style.getPropertyValue('--entry-index')
	)
}

export function finishAnimation(row: HTMLElement, animationName: string): void {
	const event = new Event('animationend', { bubbles: true })
	Object.defineProperty(event, 'animationName', { value: animationName })
	row.dispatchEvent(event)
}

export function seenUrls(): string[] {
	return JSON.parse(localStorage.getItem('thenews:seen:v1:hn') ?? '[]')
}
