import { count, timeAgo } from '../format.ts'
import { locale, m } from '../i18n/index.ts'
import { sourceById } from '../sources/index.ts'
import type { SourceMeta } from '../sources/types.ts'
import { HOUR } from '../time.ts'
import { el, mountBadgeIcon } from '../ui/dom.ts'

const example = m.examples
function discussion(points: number, comments: number, hours?: number): string {
	const meta = [count(points, 'point'), count(comments, 'comment')]
	if (hours) meta.push(timeAgo(0, hours * HOUR))
	return meta.join(' · ')
}
const editions = {
	hn: [
		[example.books, discussion(428, 96, 2)],
		[example.paper, discussion(302, 61, 3)],
		[example.sea, discussion(186, 43, 5)],
		[example.rail, discussion(118, 28, 6)],
	],
	mastodon: [
		[example.web, `${count(162, 'share')} · social.example`],
		[example.forest, `${count(97, 'share')} · field.example`],
		[example.weather, `${count(52, 'share')} · build.example`],
		[example.gardening, `${count(45, 'share')} · garden.example`],
	],
	github: [
		[example.lumen, `${count(2300, 'star')} · Rust`],
		[example.papertrail, `${count(1400, 'star')} · TypeScript`],
		[example.atlas, `${count(871, 'star')} · Go`],
		[example.grain, `${count(539, 'star')} · Swift`],
	],
	lobsters: [
		[example.database, discussion(92, 17)],
		[example.code, discussion(63, 29)],
		[example.types, discussion(47, 18)],
		[example.rows, discussion(32, 12)],
	],
	wired: [
		[example.bikes, `${example.transport} · ${timeAgo(0, 1 * HOUR)}`],
		[example.sounds, `${example.culture} · ${timeAgo(0, 2 * HOUR)}`],
		[example.trees, `${example.science} · ${timeAgo(0, 4 * HOUR)}`],
		[example.pocket, `${example.gear} · ${timeAgo(0, 5 * HOUR)}`],
	],
	cisakev: [
		[example.appliance, example.networkMeta],
		[example.patch, example.browserMeta],
		[example.email, example.emailMeta],
		[example.system, example.systemMeta],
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

interface Channel {
	tile: HTMLButtonElement
	tab: HTMLButtonElement
	trace: SVGPathElement
	pulse: SVGPathElement
	source: SourceMeta
	id: keyof typeof editions
}

function createChannels(
	orbit: HTMLElement,
	dock: HTMLElement,
	paths: SVGSVGElement,
	paper: HTMLElement
): Channel[] {
	const channels: Channel[] = []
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
			button.onclick = () => selectChannel(channel, channels, paper)
			button.onpointerenter = button.onfocus = () => route.classList.add('lit')
			button.onpointerleave = button.onblur = () => route.classList.remove('lit')
		}
		orbit.append(tile)
		dock.append(tab)
	}

	return channels
}

function selectChannel(current: Channel, channels: readonly Channel[], paper: HTMLElement): void {
	for (const { tile, tab, id, trace } of channels) {
		const active = current.id === id
		tile.setAttribute('aria-pressed', String(active))
		tab.setAttribute('aria-pressed', String(active))
		trace.parentElement?.classList.toggle('selected', active)
	}
	const { source, id } = current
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

function redraw(
	stage: HTMLElement,
	phone: HTMLElement,
	paths: SVGSVGElement,
	channels: readonly Channel[]
): void {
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

export function preview(stage: HTMLElement): void {
	const orbit = stage.querySelector<HTMLElement>('.orbit')
	const dock = stage.querySelector<HTMLElement>('.dock')
	const paper = stage.querySelector<HTMLElement>('.sample')
	const paths = stage.querySelector<SVGSVGElement>('.paths')
	const phone = stage.querySelector<HTMLElement>('.phone')
	const date = stage.querySelector('time')
	if (!orbit || !dock || !paper || !paths || !phone || !date) return
	date.textContent = new Intl.DateTimeFormat(locale, {
		weekday: 'short',
		month: 'short',
		day: 'numeric',
	}).format(new Date())

	const channels = createChannels(orbit, dock, paths, paper)
	if (channels[0]) selectChannel(channels[0], channels, paper)
	new ResizeObserver(() => redraw(stage, phone, paths, channels)).observe(stage)
}
