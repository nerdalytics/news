import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { SourceMeta } from '../src/sources/types.ts'
import { mountBadgeIcon } from '../src/ui/dom.ts'

let mode: 'load' | 'error' = 'load'
const realSrc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src')
if (!realSrc) throw new Error('jsdom HTMLImageElement.src accessor missing')

beforeEach(() => {
	Object.defineProperty(HTMLImageElement.prototype, 'src', {
		configurable: true,
		set(this: HTMLImageElement, value: string) {
			this.setAttribute('src', value)
			queueMicrotask(() =>
				mode === 'load' ? this.onload?.(new Event('load')) : this.onerror?.(new Event('error'))
			)
		},
		get(this: HTMLImageElement): string {
			return this.getAttribute('src') ?? ''
		},
	})
})

afterEach(() => {
	Object.defineProperty(HTMLImageElement.prototype, 'src', realSrc)
	mode = 'load'
})

const source = (over: Partial<SourceMeta>): SourceMeta => ({
	id: 'x',
	name: 'X',
	tagline: '',
	group: 'news',
	mark: 'X',
	badge: ['#000000', '#ffffff'],
	accent: ['#000000', '#ffffff'],
	home: 'https://x.test/',
	comments: false,
	language: 'en',
	fetch: 'browser',
	ttl: 10,
	...over,
})

const badge = (): HTMLElement => {
	const node = document.createElement('span')
	node.textContent = 'X'
	return node
}

const settled = (): Promise<void> =>
	new Promise((resolve) => {
		queueMicrotask(resolve)
	})

describe('mountBadgeIcon', () => {
	it('swaps the mark for the loaded image', async () => {
		const node = badge()
		mountBadgeIcon(node, source({ icon: 'https://x.test/i.png' }))
		await settled()
		const img = node.querySelector('img.badge-icon')
		expect((img as HTMLImageElement).src).toBe('https://x.test/i.png')
		expect((img as HTMLImageElement).alt).toBe('')
		expect(node.textContent).toBe('')
	})

	it('tints monochrome icons white through a filter', async () => {
		const node = badge()
		mountBadgeIcon(node, source({ icon: 'https://x.test/i.svg', iconMono: true }))
		await settled()
		const img = node.querySelector('img.badge-icon-mono')
		expect((img as HTMLImageElement).src).toBe('https://x.test/i.svg')
		expect(node.textContent).toBe('')
	})

	it('keeps the mark when the icon fails to load', async () => {
		mode = 'error'
		const node = badge()
		mountBadgeIcon(node, source({ icon: 'https://x.test/i.png' }))
		await settled()
		expect(node.textContent).toBe('X')
		expect(node.children.length).toBe(0)
	})

	it('leaves badges without an icon untouched', () => {
		const node = badge()
		mountBadgeIcon(node, source({}))
		expect(node.textContent).toBe('X')
		expect(node.children.length).toBe(0)
	})
})
