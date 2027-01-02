import { languageOverride, m, message } from '../i18n/index.ts'
import { sourceSearch } from '../source-search.ts'
import { SOURCES } from '../sources/index.ts'
import { GROUPS, LANGUAGES, type SourceMeta } from '../sources/types.ts'
import { el, icon, slideView } from '../ui/dom.ts'
import { interfaceLanguage, takeLanguageDraft } from '../ui/interface-language.ts'
import { createLanguageFilter } from '../ui/language-filter.ts'
import { enableReorder } from '../ui/reorder.ts'
import { reorderHandle } from '../ui/reorder-keys.ts'
import { sourceSuggestion } from '../ui/source-suggestion.ts'
import { MAX_SEARCH_LENGTH } from '../validation.ts'
import { pageCopy } from './copy.ts'
import { badge, preview } from './preview.ts'

function node<T extends HTMLElement = HTMLElement>(selector: string): T {
	const value = document.querySelector<T>(selector)
	if (!value) throw new Error(`Missing ${selector}`)
	return value
}

const example = SOURCES.filter((s) => ['hn', 'github', 'mastodon'].includes(s.id))

function sortDemo(): void {
	const list = node('.sort-list')
	const status = node('#order-status')
	const help = el('span', 'sr', m.filters.reorderKeys)
	help.id = 'sample-reorder-keys'
	list.after(help)
	const sort = node('#sort')
	const levels = [36, 92, 65]
	const rows = example.map((source, i) => {
		const row = el('li')
		const handle = reorderHandle(source.name, 'sample')
		handle.append(icon('grip'))
		row.dataset.id = source.id
		const heat = el('span', 'heat')
		const level = levels[i] ?? 0
		heat.style.setProperty('--level', String(level))
		heat.setAttribute('aria-label', message(m.welcome.temperature, { level }))
		row.append(badge(source), el('span', 'src-name', source.name), heat, handle)
		list.append(row)
		return { row, level }
	})
	let sortedByHeat = false
	const announce = () => {
		status.textContent = Array.from(list.children, (r) => r.textContent).join(', ')
	}
	enableReorder(list, {
		live: status,
		scroller: list,
		onChange: () => {
			sortedByHeat = false
			sort.textContent = m.common.sort
			announce()
		},
	})
	const sorted = rows.toSorted((a, b) => b.level - a.level)
	sort.onclick = () => {
		const reset = sortedByHeat
		sortedByHeat = !reset
		slideView(() => {
			list.append(...(reset ? rows : sorted).map(({ row }) => row))
			sort.textContent = reset ? m.common.sort : m.welcome.resetOrder
			announce()
		}, 'sort')
	}
}

function arrivals(): void {
	const feed = node('#fresh')
	const replay = node('#replay')
	let updated = false
	const render = () => {
		feed.replaceChildren(
			el('li', 'new', updated ? m.examples.camera : m.examples.screens),
			el('li', updated ? 'new' : 'read', m.examples.garden),
			el('li', 'read', m.examples.observatory)
		)
		replay.textContent = updated ? m.welcome.resetExample : m.welcome.replay
	}
	render()
	replay.onclick = () => {
		updated = !updated
		render()
	}
}

function segments(group: HTMLElement, change: (i: number) => void): void {
	const buttons = Array.from(group.querySelectorAll('button'))
	buttons.forEach((button, i) => {
		button.onclick = () => {
			for (const b of buttons) b.setAttribute('aria-pressed', String(b === button))
			change(i)
		}
	})
	change(0)
}

function activity(): void {
	const chart = node('.chart')
	const counts = [
		[23, 108],
		[8, 32],
		[0, 9],
	]
	const bars = example.map((source) => {
		const row = el('div')
		const bar = el('span', 'meter')
		const count = el('strong')
		row.append(el('span', undefined, source.name), bar, count)
		chart.append(row)
		return { bar, count }
	})
	segments(node('.activity .segments'), (i) => {
		node('.activity figcaption span').textContent = i === 0 ? m.welcome.readingDays : m.stats.opens
		const values = counts.map((row) => row[i] ?? 0)
		bars.forEach(({ bar, count }, j) => {
			const value = values[j] ?? 0
			bar.style.setProperty('--width', String(value / Math.max(...values)))
			count.textContent = String(value)
		})
	})
}

function catalogueSelection() {
	const readerLinks = document.querySelectorAll<HTMLAnchorElement>('a[href="../app/"]')
	const link = node<HTMLAnchorElement>('#continue')
	const picks = new Set(
		takeLanguageDraft()
			?.split(',')
			.filter((id) => SOURCES.some((source) => source.id === id))
	)
	node('header nav').prepend(interfaceLanguage(() => [...picks].join(',')))
	const update = () => {
		const href = readerLink(picks.size ? `#pick=${[...picks].join(',')}` : '')
		for (const reader of readerLinks) reader.href = href
		link.textContent = picks.size
			? message(m.welcome.continue, { n: picks.size })
			: m.welcome.openApp
		link.setAttribute(
			'aria-label',
			picks.size ? message(m.welcome.continueLabel, { n: picks.size }) : m.welcome.openApp
		)
	}
	update()
	return (source: SourceMeta) => {
		const button = el('button')
		button.setAttribute('aria-pressed', String(picks.has(source.id)))
		const title = el('span', undefined, source.name)
		title.append(el('small', undefined, `${LANGUAGES[source.language]} · ${source.tagline}`))
		button.append(badge(source, true), title)
		button.onclick = () => {
			if (picks.has(source.id)) picks.delete(source.id)
			else picks.add(source.id)
			button.setAttribute('aria-pressed', String(picks.has(source.id)))
			update()
		}
		return button
	}
}

function catalogue(): void {
	const search = node<HTMLInputElement>('.tools input')
	search.maxLength = MAX_SEARCH_LENGTH
	const category = node<HTMLSelectElement>('.tools select')
	const languages = createLanguageFilter(() => resetPage())
	node('.tools').after(languages.element)
	const grid = node('.catalogue')
	grid.after(sourceSuggestion())
	const more = node<HTMLButtonElement>('#more')
	const results = node('#results')

	for (const group of GROUPS) category.add(new Option(group.label, group.id))
	const sourceButton = catalogueSelection()
	const batch = 9
	let expanded = false
	const render = () => {
		const query = sourceSearch(search.value)
		const matches = SOURCES.filter(
			(s) =>
				languages.matches(s.language) &&
				(!category.value || s.group === category.value) &&
				query.matches(s)
		)
		grid.replaceChildren(...matches.slice(0, expanded ? matches.length : batch).map(sourceButton))
		results.textContent = matches.length
			? message(m.welcome.results, { shown: grid.childElementCount, total: matches.length })
			: m.welcome.noMatches
		more.hidden = matches.length <= batch
		more.textContent = expanded ? m.welcome.fewer : m.welcome.more
	}
	const resetPage = () => {
		expanded = false
		render()
	}
	search.oninput = category.onchange = resetPage
	more.onclick = () => {
		expanded = !expanded
		render()
		node('.tools').scrollIntoView({ block: 'start' })
	}
	render()
}

function readerLink(hash: string): string {
	const url = new URL('../app/', location.href)
	if (languageOverride) url.searchParams.set('lang', languageOverride)
	url.hash = hash
	return url.href
}

document.title = m.welcome.title
for (const link of document.querySelectorAll<HTMLAnchorElement>('a[href^="../app/#"]'))
	link.href = readerLink(link.hash)
for (const element of document.querySelectorAll<HTMLElement>('[data-copy]')) {
	const text = message(pageCopy(m, element.dataset.copy), { n: SOURCES.length })
	const parts = text.split('*')
	element.replaceChildren(
		...parts.map((part, index) =>
			index % 2 ? el(element.tagName === 'P' ? 'strong' : 'em', undefined, part) : part
		)
	)
}
for (const element of document.querySelectorAll<HTMLElement>('[data-label]')) {
	const text = pageCopy(m, element.dataset.label)
	element.setAttribute('aria-label', text)
	if (element instanceof HTMLInputElement) element.placeholder = text
}
preview(node('.stage'))
sortDemo()
arrivals()
segments(node('.features .segments'), (i) => {
	node('#filtered').dataset.mode = ['show', 'dim', 'hide'][i]
})
activity()
catalogue()
const visible = new IntersectionObserver((entries) => {
	for (const entry of entries) entry.target.classList.toggle('in-view', entry.isIntersecting)
})
for (const demo of document.querySelectorAll('.stage, #fresh')) visible.observe(demo)
