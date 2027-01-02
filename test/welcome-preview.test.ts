import { expect, it, vi } from 'vitest'
import { required, requiredElement } from './required.ts'
import { redraw, tap, visibility } from './welcome-fixture.ts'

const leftPath = /^M50,200 .* 200,200$/
const rightPath = /^M550,200 .* 400,200$/
const pickedSources = /^#pick=.+/
const githubFirst = /GitHub.*Mastodon/
const mastodonFirst = /Mastodon.*GitHub/

it('previews samples through both source controls without a reader session', () => {
	tap('.tile[aria-label="GitHub"]')
	expect(document.querySelector('.sample-title strong')?.textContent).toBe('GitHub')
	expect(document.querySelector('.dock [aria-pressed=true]')?.getAttribute('aria-label')).toBe(
		'GitHub'
	)
	tap('.dock [aria-label="Mastodon"]')
	expect(document.querySelector('.sample-title strong')?.textContent).toBe('Mastodon')
	expect(document.querySelectorAll('.paths .selected')).toHaveLength(1)
})

it('routes preview lines to the nearest side of the phone and tracks selection and visibility', () => {
	const stage = requiredElement<HTMLElement>('.stage')
	const phone = requiredElement<HTMLElement>('.phone', stage)
	const [left, right] = stage.querySelectorAll<HTMLElement>('.tile')
	stage.getBoundingClientRect = () => new DOMRect(10, 20, 600, 400)
	phone.getBoundingClientRect = () => new DOMRect(210, 30, 200, 380)
	required(left).getBoundingClientRect = () => new DOMRect(40, 200, 40, 40)
	required(right).getBoundingClientRect = () => new DOMRect(540, 200, 40, 40)
	redraw()
	expect(stage.querySelector('.paths')?.getAttribute('viewBox')).toBe('0 0 600 400')
	const routes = stage.querySelectorAll('.paths g')
	const [start, end] = [...routes].slice(0, 2).map((group) => {
		const path = group.querySelector('path')?.getAttribute('d')
		expect(group.querySelector('.pulse')?.getAttribute('d')).toBe(path)
		return path
	})
	expect(start).toMatch(leftPath)
	expect(end).toMatch(rightPath)
	visibility([{ target: stage, isIntersecting: true }])
	required(right).click()
	expect(stage.querySelector('.in-view .selected .pulse')).toBe(
		required(routes[1]).querySelector('.pulse')
	)
	visibility([{ target: stage, isIntersecting: false }])
	expect(stage.querySelector('.in-view .selected .pulse')).toBeNull()
	required(left).click()
	expect(stage.querySelector('.selected')).toBe(routes[0])
})

it('keeps a pick from the expanded catalogue after collapsing and removes it on a second tap', () => {
	const tools = requiredElement<HTMLElement>('.tools')
	tools.scrollIntoView = vi.fn()
	const count = () => document.querySelectorAll('.catalogue button').length
	const next = requiredElement<HTMLAnchorElement>('#continue')
	const initial = count()
	tap('#more')
	expect(count()).toBeGreaterThan(initial)
	tap('.catalogue button:last-child')
	const pick = next.hash
	expect(pick).toMatch(pickedSources)
	tap('#more')
	expect(count()).toBe(initial)
	expect(next.hash).toBe(pick)
	tap('#more')
	tap('.catalogue [aria-pressed=true]')
	expect(next.hash).toBe('')
	expect(tools.scrollIntoView).toHaveBeenCalledWith({ block: 'start' })
})

it('announces a manual keyboard reorder after sorting by temperature', () => {
	const button = requiredElement<HTMLElement>('#sort')
	const original = button.textContent
	for (const row of document.querySelectorAll('.sort-list li')) row.getAnimations = () => []
	vi.stubGlobal('matchMedia', () => ({ matches: false }))
	button.click()
	expect(document.querySelector('#order-status')?.textContent).toMatch(githubFirst)
	vi.stubGlobal('matchMedia', () => ({ matches: true }))
	requiredElement('.sort-list .handle').dispatchEvent(
		new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })
	)
	expect(button.textContent).toBe(original)
	expect(document.querySelector('.sort-list li')?.getAttribute('data-id')).toBe('mastodon')
	expect(document.querySelector('#order-status')?.textContent).toMatch(mastodonFirst)
})
it('shows a new headline and marks an edit unread in place, then resets the sample', () => {
	const rows = () => [...document.querySelectorAll('#fresh li')]
	const original = rows().map((row) => row.textContent)
	const replay = requiredElement('#replay')
	const label = replay.textContent
	expect(rows()[1]?.classList.contains('read')).toBe(true)
	tap('#replay')
	const [arrival, edited, unchanged] = rows()
	expect(arrival?.textContent).toContain('camera')
	expect(arrival?.classList.contains('new')).toBe(true)
	expect(edited?.textContent).toBe(original[1])
	expect(edited?.classList.contains('new')).toBe(true)
	expect(unchanged?.textContent).toBe(original[2])
	expect(unchanged?.classList.contains('read')).toBe(true)
	expect(replay.textContent).not.toBe(label)
	tap('#replay')
	expect(rows().map((row) => row.textContent)).toEqual(original)
	expect(rows()[1]?.classList.contains('read')).toBe(true)
	expect(replay.textContent).toBe(label)
})

it('previews sorting, filtering and activity in isolation', () => {
	tap('#sort')
	expect(document.querySelector('.sort-list li')?.getAttribute('data-id')).toBe('github')
	tap('#sort')
	expect(document.querySelector('.sort-list li')?.getAttribute('data-id')).toBe('hn')
	tap('button[value=hide]')
	expect(document.querySelector('#filtered')?.getAttribute('data-mode')).toBe('hide')
	expect(document.querySelector('#privacy')?.textContent).toContain('After 30 days')
	expect(document.querySelector('.activity figcaption')?.textContent).toContain('Reading days')
	expect(document.querySelector('.chart strong')?.textContent).toBe('23')
	const mastodon = [...document.querySelectorAll('.chart > div')].find(
		(row) => row.querySelector('span')?.textContent === 'Mastodon'
	)
	expect(mastodon?.querySelector('strong')?.textContent).toBe('0')
	tap('.activity button:last-child')
	expect(document.querySelector('.activity figcaption')?.textContent).toContain('Source opens')
	expect(document.querySelector('.chart strong')?.textContent).toBe('108')
	expect(mastodon?.querySelector('strong')?.textContent).toBe('9')
	expect(document.querySelector('[data-copy="welcome.readingHelp"]')?.textContent).toContain(
		'Mastodon has 9 opens and no reading days'
	)
})
