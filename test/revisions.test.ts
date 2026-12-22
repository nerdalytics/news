import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { peek, refresh } from '../src/cache.ts'
import { byPublication } from '../src/publication.ts'
import { isRead, markRead } from '../src/read.ts'
import { isSeen, markSeen } from '../src/seen.ts'
import { setBlocklist } from '../src/settings.ts'
import { parse as advisories } from '../src/sources/ghadvisories.ts'
import { parse as breaches } from '../src/sources/hibp.ts'
import { sourceById } from '../src/sources/index.ts'
import { normalizeItems } from '../src/sources/items.ts'
import { parse as questions } from '../src/sources/stackoverflow.ts'
import { parse as posts } from '../src/sources/wordpress.ts'
import { DAY } from '../src/time.ts'
import { Column } from '../src/ui/column.ts'

const time = Date.UTC(2026, 10, 15)
const url = 'https://example.org/article'
const title = 'Cloud Run'
const item = { id: 'test', title, url, time }
const iso = (days: number) => new Date(time + days * DAY).toISOString()
const source = sourceById('anriku')!

beforeEach(() => localStorage.clear())
afterEach(() => {
	vi.unstubAllGlobals()
	vi.restoreAllMocks()
})

describe('publication order', () => {
	it('uses the time of day, then a numeric URL comparison with a stable final tie', () => {
		const rows = [
			{ url: `${url}10`, time },
			{ url: `${url}2`, time },
			{ url: `${url}02`, time },
			{ url, time: time - 1 },
			{ url: `${url}11`, time: time + 1 },
			{ url },
		]
		for (const order of [rows, rows.toReversed()]) {
			expect(order.toSorted(byPublication)).toEqual([
				rows[4],
				rows[2],
				rows[1],
				rows[0],
				rows[3],
				rows[5],
			])
		}
		expect(byPublication(item, { ...item, url: 'https://EXAMPLE.org/article' })).toBe(0)
		expect(byPublication(rows[0]!, rows[2]!)).toBeGreaterThan(0)
		expect(byPublication(rows[1]!, rows[2]!)).toBeGreaterThan(0)
		expect(byPublication(rows[2]!, rows[1]!)).toBeLessThan(0)
	})
	it('keeps WordPress publication in UTC and selects recent posts before cutting off', () => {
		const post = (n: number) => ({
			id: n,
			link: `${url}${n}`,
			title: { rendered: title },
			date_gmt: iso(n).slice(0, -1),
			modified_gmt: iso(30 - n).slice(0, -1),
		})
		const result = posts(Array.from({ length: 21 }, (_, n) => post(n)))
		expect(result.map((x) => x.id)).toEqual(Array.from({ length: 20 }, (_, i) => String(20 - i)))
		expect(result.at(-1)).toMatchObject({ time: time + DAY, modifiedAt: time + 29 * DAY })
	})
	it('uses advisory publication and breach addition dates, including URL fragments in ties', () => {
		const published_at = iso(0)
		const updated_at = iso(3)
		expect(
			advisories(
				[10, 2].map((n) => ({
					ghsa_id: String(n),
					html_url: `${url}${n}`,
					summary: title,
					published_at,
					updated_at,
				}))
			)[0]
		).toMatchObject({ id: '2', time, modifiedAt: time + 3 * DAY })
		expect(
			breaches(
				[10, 2].map((n) => ({
					Name: `B${n}`,
					Title: title,
					AddedDate: published_at,
					ModifiedDate: updated_at,
				}))
			)[0]
		).toMatchObject({ id: 'B2', time, modifiedAt: time + 3 * DAY })
	})
	it('leaves unverified WordPress feeds in their original order', () => {
		const row = (day: number) => ({
			link: `${url}${day}`,
			title: { rendered: title },
			date_gmt: iso(day).slice(0, -1),
			modified_gmt: iso(5).slice(0, -1),
		})
		const input = [row(1), row(3)]
		const result = posts(input, false)
		expect(result.map((post) => post.url)).toEqual(input.map((post) => post.link))
		expect(result[0]).not.toHaveProperty('modifiedAt')
	})
	it('preserves ranked questions and ignores answer activity', () => {
		const question = {
			question_id: 1,
			link: url,
			title,
			creation_date: 100,
			score: 1,
			answer_count: 1,
			last_activity_date: 300,
		}
		expect(
			questions({
				items: [question, { ...question, question_id: 2, creation_date: 200, last_edit_date: 250 }],
			})
		).toMatchObject([
			{ id: '1', time: 100000, modifiedAt: 100000 },
			{ id: '2', time: 200000, modifiedAt: 250000 },
		])
	})
	it('ignores malformed revision timestamps and does not infer a publication date', () => {
		const { time: original, ...undated } = item
		expect(
			normalizeItems([
				{ ...item, modifiedAt: 'later' },
				{ ...undated, modifiedAt: original },
			])
		).toEqual([item, undated])
	})
})

describe('revision history', () => {
	it('baselines an existing read URL and resurfaces only a later revision, surviving stale or missing values', async () => {
		const articleUrl = 'https://dev.to/author/article'
		const dev = sourceById('devto')!
		const article = { id: 1, title, url: articleUrl, published_at: iso(0) }
		localStorage.setItem(
			'thenews:feed:v1:devto',
			JSON.stringify({ fetchedAt: Date.now(), items: [{ ...item, url: articleUrl }] })
		)
		const show = async (edited_at: string | null) => {
			vi.stubGlobal(
				'fetch',
				vi.fn(async () => Response.json([{ ...article, edited_at }]))
			)
			await refresh(dev, 'high')
		}
		markRead(articleUrl)
		markSeen('devto', [articleUrl])
		markSeen('hn', [articleUrl])
		await show(iso(1))
		expect(isRead(articleUrl)).toBe(true)
		expect(isSeen('devto', articleUrl)).toBe(true)
		await show(iso(2))
		expect(isRead(articleUrl)).toBe(false)
		expect(isSeen('devto', articleUrl)).toBe(false)
		expect(isSeen('hn', articleUrl)).toBe(true)
		markRead(articleUrl)
		markSeen('devto', [articleUrl])
		for (const stamp of [null, iso(1), 'invalid', iso(2)]) {
			await show(stamp)
			expect(peek('devto')?.items[0]).toMatchObject({ time, modifiedAt: time + 2 * DAY })
			expect(isRead(articleUrl)).toBe(true)
			expect(isSeen('devto', articleUrl)).toBe(true)
		}
		await show(iso(3))
		expect(isRead(articleUrl)).toBe(false)
	})
	it('updates the visible unread state and source indicator after restoring a hosted feed', async () => {
		const initial = [
			{ ...item, id: 'first', url: `${url}1`, time: time + DAY, modifiedAt: time + DAY },
			{ ...item, modifiedAt: time },
		]
		localStorage.setItem(
			'thenews:feed:v1:anriku',
			JSON.stringify({ fetchedAt: Date.now(), items: initial })
		)
		markRead(url)
		markSeen(
			source.id,
			initial.map((i) => i.url)
		)
		const column = new Column(source, vi.fn(), vi.fn())
		expect(column.hasUnseenItems()).toBe(false)
		expect(column.el.querySelector('.item.is-read')?.getAttribute('data-url')).toBe(url)
		const items = [initial[0], { ...item, modifiedAt: time + 3 * DAY }]
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => Response.json({ generatedAt: Date.now(), items }))
		)
		await column.refresh()
		expect(column.hasUnseenItems()).toBe(true)
		expect(column.el.querySelector('.item.is-read')).toBeNull()
		expect([...column.itemUrls()]).toEqual(initial.map((i) => i.url))
		expect(peek(source.id)?.items).toEqual(items)
		column.remove()
	})
	it('keeps edits outside the age filter or beyond the 20-item window from resetting history', async () => {
		vi.spyOn(Date, 'now').mockReturnValue(time + 40 * DAY)
		const wp = sourceById('netzpolitik')!
		const article = (n: number) => ({
			id: n,
			title: { rendered: title },
			link: `${url}${n}`,
			date_gmt: iso(n).slice(0, -1),
			modified_gmt: iso(25).slice(0, -1),
		})
		const feed = Array.from({ length: 20 }, (_, n) => article(n))
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => Response.json(feed))
		)
		await refresh(wp, 'high')
		const links = feed.map((row) => row.link)
		markSeen(wp.id, links)
		for (const link of links) markRead(link)
		const updated = feed.map((post) => ({ ...post, modified_gmt: iso(30).slice(0, -1) }))
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => Response.json([...updated, article(20)]))
		)
		setBlocklist(wp.id, { keywords: [], advanced: '', mode: 'dim', age: { min: 0, max: DAY } })
		const result = await refresh(wp, 'high')
		expect(result.items.map((row) => row.url)).not.toContain(links[0])
		expect(links.every((link) => isRead(link) && isSeen(wp.id, link))).toBe(true)
		setBlocklist(wp.id, { keywords: [], advanced: '', mode: 'dim' })
		await refresh(wp, 'high')
		expect(links.every((link) => isRead(link) && isSeen(wp.id, link))).toBe(true)
	})
})
