import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { sourceById } from '../src/sources/index.ts'
import { siteOf } from '../src/ui/feed-row.ts'
import { FakeObserver, item } from './column-fixture.ts'
import { required } from './required.ts'

describe('siteOf', () => {
	const hn = required(sourceById('hn'))
	const github = required(sourceById('github'))

	it('returns the host a link aggregator entry points to', () => {
		expect(siteOf(item('https://www.slate.com/story'), hn)).toBe('slate.com')
		expect(siteOf(item('https://github.com/octo/thing'), hn)).toBe('github.com')
	})

	it('returns nothing when the link stays on the source', () => {
		expect(siteOf(item('https://news.ycombinator.com/item?id=1'), hn)).toBeUndefined()
		expect(siteOf(item('https://github.com/octo/thing'), github)).toBeUndefined()
	})
})

beforeEach(() => {
	localStorage.clear()
	globalThis.IntersectionObserver = FakeObserver as unknown as typeof IntersectionObserver
})

afterEach(() => {
	vi.resetModules()
})

async function columnFor(sourceId: string, hostedRecord?: number) {
	if (hostedRecord !== undefined) {
		localStorage.setItem('thenews:hosted:v1', JSON.stringify({ [sourceId]: hostedRecord }))
	}
	localStorage.setItem(
		`thenews:feed:v1:${sourceId}`,
		JSON.stringify({ fetchedAt: Date.now(), items: [item('https://example.com/a')] })
	)
	const { Column } = await import('../src/ui/column.ts')
	const { sourceById: byId } = await import('../src/sources/index.ts')
	const column = new Column(
		required(byId(sourceId)),
		() => undefined,
		() => undefined
	)
	await column.activate()
	return column
}

it('marks the article language without changing reader controls or mixed feeds', async () => {
	const column = await columnFor('graffica')
	expect(column.el.querySelector('.title')?.getAttribute('lang')).toBe('es')
	expect(column.el.querySelector('.meta')?.hasAttribute('lang')).toBe(false)
	const mixed = await columnFor('github')
	expect(mixed.el.querySelector('.title')?.hasAttribute('lang')).toBe(false)
})

it('labels a cached breach in the UI language and keeps the original title', async () => {
	const column = await columnFor('hibp')
	expect(column.el.querySelector('.title')?.textContent).toBe('A title breach')
	expect(column.el.querySelector('.title')?.hasAttribute('lang')).toBe(false)
})

it('shows the live fetch time for a browser source despite a stale hosted record', async () => {
	const column = await columnFor('hn', Date.now() - 8 * 3600 * 1000)
	expect(column.el.querySelector('.col-foot')?.textContent).toContain('Updated just now')
})

it('keeps showing the publish time for a hosted source', async () => {
	const column = await columnFor('lobsters', Date.now() - 2 * 3600 * 1000)
	expect(column.el.querySelector('.col-foot')?.textContent).toContain('Updated 2 hours ago')
})
