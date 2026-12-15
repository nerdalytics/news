import { SOURCES } from '../sources/index'
import { GROUPS, LANGUAGES } from '../sources/types'
import { el, icon, prefersReducedMotion } from '../ui/dom'
import { createLanguageFilter, searchText } from '../ui/language-filter'
import { enableReorder } from '../ui/reorder'
import { badge, preview } from './preview'

function node<T extends HTMLElement = HTMLElement>(selector: string): T {
	const value = document.querySelector<T>(selector)
	if (!value) throw new Error(`Missing ${selector}`)
	return value
}

const example = SOURCES.filter((s) => ['hn', 'github', 'mastodon'].includes(s.id))

function sortDemo(): void {
	const list = node('.sort-list')
	const status = node('#order-status')
	const sort = node('#sort')
	const levels = [36, 92, 65]
	const rows = example.map((source, i) => {
		const row = el('li')
		const handle = el('button', 'handle')
		handle.setAttribute('aria-label', `Move ${source.name} by dragging or using arrow keys`)
		handle.append(icon('grip'))
		row.dataset.id = source.id
		const heat = el('span', 'heat')
		const level = levels[i] ?? 0
		heat.style.setProperty('--level', String(level))
		heat.setAttribute('aria-label', `Temperature ${level}`)
		row.append(badge(source), el('span', undefined, source.name), heat, handle)
		list.append(row)
		return { row, level }
	})
	const announce = () => {
		status.textContent = Array.from(list.children, (r) => r.textContent).join(', ')
	}
	enableReorder(list, {
		scroller: list,
		onMove: () => {},
		onChange: () => {
			sort.textContent = 'Sort by temperature'
			announce()
		},
	})
	const sorted = rows.toSorted((a, b) => b.level - a.level)
	sort.onclick = () => {
		const reset = sort.textContent === 'Reset order'
		const before = rows.map(({ row }) => row.getBoundingClientRect().top)
		list.append(...(reset ? rows : sorted).map(({ row }) => row))
		if (!prefersReducedMotion())
			rows.forEach(({ row }, i) => {
				const y = (before[i] ?? 0) - row.getBoundingClientRect().top
				row.animate([{ translate: `0 ${y}px` }, { translate: '0 0' }], {
					duration: 340,
					easing: 'ease-out',
				})
			})
		sort.textContent = reset ? 'Sort by temperature' : 'Reset order'
		announce()
	}
}

function arrivals(): void {
	const feed = node('#fresh')
	let next = false
	const populate = () => {
		const titles = next
			? ['A camera built from scratch', 'What makes a map legible?', 'The color of early screens']
			: ['The color of early screens', 'A garden on a rooftop', 'Inside a tiny observatory']
		feed.replaceChildren(...titles.map((title, i) => el('li', i === 2 ? 'read' : 'new', title)))
		next = !next
	}
	populate()
	node('#replay').onclick = populate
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
		[8, 39, 108, 390],
		[4, 24, 90, 246],
		[3, 12, 56, 201],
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
		const values = counts.map((row) => row[i] ?? 0)
		bars.forEach(({ bar, count }, j) => {
			const value = values[j] ?? 0
			bar.style.setProperty('--width', String(value / Math.max(...values)))
			count.textContent = String(value)
		})
	})
}

function catalogue(): void {
	const search = node<HTMLInputElement>('.tools input')
	const category = node<HTMLSelectElement>('.tools select')
	const languages = createLanguageFilter(() => resetPage())
	node('.tools').after(languages.element)
	const grid = node('.catalogue')
	const more = node<HTMLButtonElement>('#more')
	const link = node<HTMLAnchorElement>('#continue')
	const results = node('#results')
	node('#total').textContent = String(SOURCES.length)
	for (const group of GROUPS) category.add(new Option(group.label, group.id))
	const picks = new Set<string>()
	const batch = 9
	let expanded = false
	let matches = SOURCES
	const update = () => {
		link.href = picks.size ? `../app/#pick=${[...picks].join(',')}` : '../app/'
		link.textContent = picks.size ? `Continue (${picks.size}) →` : 'Open →'
		link.setAttribute(
			'aria-label',
			picks.size ? `Continue to TheNews with ${picks.size} selected` : 'Open TheNews'
		)
		results.textContent = matches.length
			? `${grid.childElementCount} of ${matches.length}`
			: 'No matches. Try another name, category or language.'
		more.hidden = matches.length <= batch
		more.textContent = expanded ? 'Show fewer' : 'Show all'
	}
	const render = () => {
		const term = searchText(search.value)
		matches = SOURCES.filter(
			(s) =>
				languages.matches(s.language) &&
				(!category.value || s.group === category.value) &&
				searchText(`${s.name} ${s.id} ${s.tagline}`).includes(term)
		)
		grid.replaceChildren(
			...matches.slice(0, expanded ? matches.length : batch).map((source) => {
				const button = el('button')
				button.setAttribute('aria-pressed', String(picks.has(source.id)))
				const title = el('span', undefined, source.name)
				title.append(el('small', undefined, `${LANGUAGES[source.language]} · ${source.tagline}`))
				button.append(badge(source), title)
				button.onclick = () => {
					if (picks.has(source.id)) picks.delete(source.id)
					else picks.add(source.id)
					button.setAttribute('aria-pressed', String(picks.has(source.id)))
					update()
				}
				return button
			})
		)
		update()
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
