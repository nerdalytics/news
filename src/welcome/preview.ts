import { sourceById } from '../sources/index'
import type { SourceMeta } from '../sources/types'
import { el, mountBadgeIcon, prefersReducedMotion } from '../ui/dom'

const editions = {
	hn: [
		['Building a search engine for a million books', '428 points · 96 comments · 2h'],
		['A tiny computer made of paper', '302 points · 61 comments · 3h'],
		['Why the night sky looks different at sea', '186 points · 43 comments · 5h'],
		['Show HN: A map of forgotten railways', '118 points · 28 comments · 6h'],
	],
	mastodon: [
		['The revival of the personal web', '162 shares · social.example'],
		['What a forest sounds like at dawn', '97 shares · field.example'],
		['Making a neighborhood weather station', '52 shares · build.example'],
		['A small guide to digital gardening', '45 shares · garden.example'],
	],
	github: [
		['lumen / a tiny typesetting engine', '2.3k stars · Rust'],
		['papertrail / search your notes offline', '1.4k stars · TypeScript'],
		['atlas / maps for the command line', '871 stars · Go'],
		['grain / a film emulation toolkit', '539 stars · Swift'],
	],
	lobsters: [
		['Writing a database from scratch', '92 points · 17 comments'],
		['How I read a new codebase', '63 points · 29 comments'],
		['Adventures in type inference', '47 points · 18 comments'],
		['Parsing a billion rows in one pass', '32 points · 12 comments'],
	],
	wired: [
		['The next chapter for electric bicycles', 'Transportation · 1h'],
		['Inside a library of rare sounds', 'Culture · 2h'],
		['How cities are finding space for trees', 'Science · 4h'],
		['These cameras fit in your pocket', 'Gear · 5h'],
	],
	cisakev: [
		['Network appliance update released', 'Added today · Network'],
		['Browser security patch available', 'Added today · Browser'],
		['New advisory for email servers', 'Added yesterday · Email'],
		['Operating system update available', 'Added yesterday · System'],
	],
} as const

export function badge(source: SourceMeta, loadIcon = false): HTMLElement {
	const mark = el('span', 'mark', source.mark)
	mark.setAttribute('aria-hidden', 'true')
	mark.style.setProperty('--badge', source.badge[0])
	mark.style.color = source.badge[1]
	if (loadIcon) mountBadgeIcon(mark, source)
	return mark
}

export function preview(stage: HTMLElement): void {
	const orbit = stage.querySelector<HTMLElement>('.orbit')
	const dock = stage.querySelector<HTMLElement>('.dock')
	const paper = stage.querySelector<HTMLElement>('.sample')
	const paths = stage.querySelector<SVGSVGElement>('.paths')
	const phone = stage.querySelector<HTMLElement>('.phone')
	const date = stage.querySelector('time')
	if (!orbit || !dock || !paper || !paths || !phone || !date) return
	date.textContent = new Intl.DateTimeFormat('en', {
		weekday: 'short',
		month: 'short',
		day: 'numeric',
	}).format(new Date())
	const channels: {
		tile: HTMLButtonElement
		tab: HTMLButtonElement
		trace: SVGPathElement
		pulse: SVGPathElement
		source: SourceMeta
		id: keyof typeof editions
	}[] = []
	const ns = 'http://www.w3.org/2000/svg'
	for (const id of Object.keys(editions) as (keyof typeof editions)[]) {
		const source = sourceById(id)
		if (!source) continue
		const tile = el('button', 'tile')
		const tab = el('button')
		tile.title = source.name
		const trace = document.createElementNS(ns, 'path')
		const pulse = document.createElementNS(ns, 'path')
		const route = document.createElementNS(ns, 'g')
		route.style.setProperty('--ink', `light-dark(${source.accent[0]},${source.accent[1]})`)
		pulse.setAttribute('pathLength', '100')
		pulse.setAttribute('class', 'pulse')
		route.append(trace, pulse)
		paths.append(route)
		const channel = { tile, tab, trace, pulse, source, id }
		channels.push(channel)
		for (const button of [tile, tab]) {
			button.setAttribute('aria-label', source.name)
			button.append(badge(source, true))
			button.onclick = () => select(channel)
			button.onpointerenter = button.onfocus = () => route.classList.add('lit')
			button.onpointerleave = button.onblur = () => route.classList.remove('lit')
		}
		orbit.append(tile)
		dock.append(tab)
	}

	const select = (current: (typeof channels)[number]) => {
		for (const { tile, tab, id, trace } of channels) {
			const active = current.id === id
			tile.setAttribute('aria-pressed', String(active))
			tab.setAttribute('aria-pressed', String(active))
			trace.parentElement?.classList.toggle('selected', active)
		}
		const { source, id, pulse } = current
		if (!prefersReducedMotion() && stage.classList.contains('in-view')) {
			pulse.animate(
				[
					{ strokeDashoffset: 100, opacity: 1 },
					{ strokeDashoffset: 0, opacity: 1 },
				],
				{ duration: 380 }
			)
		}
		const head = el('div', 'sample-title')
		head.append(badge(source, true), el('strong', undefined, source.name))
		const rows = el('ol')
		for (const [title, meta] of editions[id]) {
			const item = el('li')
			item.append(el('span', undefined, title), el('small', undefined, meta))
			rows.append(item)
		}
		paper.replaceChildren(head, el('small', undefined, source.tagline), rows)
	}
	if (channels[0]) select(channels[0])
	const redraw = () => {
		const box = stage.getBoundingClientRect()
		const frame = phone.getBoundingClientRect()
		paths.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`)
		for (const { tile, trace, pulse } of channels) {
			const pos = tile.getBoundingClientRect()
			const x = pos.left + pos.width / 2 - box.left
			const y = pos.top + pos.height / 2 - box.top
			const end = (x < box.width / 2 ? frame.left : frame.right) - box.left
			const mid = (x + end) / 2
			const path = `M${x},${y} C${mid},${y} ${mid},${y * 0.62 + box.height * 0.19} ${end},${y * 0.62 + box.height * 0.19}`
			trace.setAttribute('d', path)
			pulse.setAttribute('d', path)
		}
	}
	new ResizeObserver(redraw).observe(stage)
}
