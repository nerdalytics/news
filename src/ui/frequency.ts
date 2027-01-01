import { isAvailable } from '../availability.ts'
import { locale, m, message } from '../i18n/index.ts'
import { reading } from '../reading/source-history.ts'
import { enabledIds, getSettings, updateSettings } from '../settings.ts'
import { sourceById } from '../sources/index.ts'
import { dialogCloseButton, el, enableOutsideDismiss } from './dom.ts'
import { FrequencySelection } from './frequency-selection.ts'

type Entry = ReturnType<typeof reading.report>['entries'][number]
const labels = m.frequency
const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' })
const REGULAR = 10
const OCCASIONAL = 3

function eligible(entry: Entry): boolean {
	const source = sourceById(entry.id)
	return entry.suggested && !!source && isAvailable(source)
}

function summary(entries: Entry[]): HTMLElement {
	const counts = el('dl', 'frequency-counts')
	const regular = entries.filter((e) => e.days >= REGULAR).length
	const sometimes = entries.filter((e) => e.days >= OCCASIONAL && e.days < REGULAR).length
	const rarely = entries.filter((e) => e.days > 0 && e.days < OCCASIONAL).length
	for (const [label, n] of [
		[labels.regular, regular],
		[labels.sometimes, sometimes],
		[labels.rarely, rarely],
		[labels.none, entries.length - regular - sometimes - rarely],
	] as const) {
		counts.append(el('dt', undefined, label), el('dd', undefined, String(n)))
	}
	return counts
}

function breakdown(entries: Entry[]): HTMLElement {
	const details = el('details', 'stats-explainer frequency-list')
	details.append(el('summary', undefined, labels.detail))
	details.addEventListener(
		'toggle',
		() => {
			const list = el('ol')
			for (const entry of entries.toSorted((a, b) => b.days - a.days || b.last - a.last)) {
				const source = sourceById(entry.id)
				if (!source) continue
				const row = el('li')
				const info = el('span')
				const last = entry.last
					? message(labels.last, { date: date.format(entry.last) })
					: labels.never
				info.append(el('strong', undefined, source.name), el('span', 'stats-note', last))
				row.append(info, el('strong', undefined, String(entry.days)))
				list.append(row)
			}
			details.append(list)
		},
		{ once: true }
	)
	return details
}

function review(entries: Entry[], onDisable: (selected: Set<string>) => void): void {
	const dialog = el('dialog', 'sheet frequency-sheet')
	dialog.setAttribute('aria-labelledby', 'review-title')
	dialog.setAttribute('closedby', 'any')
	const head = el('header', 'sheet-head')
	const title = el('h2', undefined, message(labels.review, { n: entries.length }))
	title.id = 'review-title'
	head.append(title, dialogCloseButton(dialog, 'link-btn done', m.common.cancel))
	const body = el('div', 'sheet-body')
	const note = el('p', 'stats-note', labels.reviewHelp)
	const guide = el('span', 'visually-hidden', labels.keys)
	guide.id = 'frequency-keys'
	dialog.setAttribute('aria-describedby', guide.id)
	body.append(note, guide)
	const actions = el('footer', 'filter-actions')
	const disable = el('button', 'primary-btn')
	disable.type = 'button'
	for (const { id } of entries) {
		const source = sourceById(id)
		if (!source) continue
		const label = el('label', 'frequency-row')
		const check = el('input', 'check')
		check.type = 'checkbox'
		check.value = id
		check.checked = true
		const lane = el('span', 'frequency-lane')
		lane.append(check)
		label.append(lane, el('span', undefined, source.name))
		body.append(label)
	}
	const count = el('span', 'visually-hidden frequency-count')
	count.setAttribute('role', 'status')
	const controller = new AbortController()
	const selection = new FrequencySelection(body, disable, count, controller.signal)
	disable.onclick = () => {
		const selected = selection.selected()
		dialog.close()
		onDisable(selected)
	}
	actions.append(disable, count)
	dialog.append(head, body, actions)
	enableOutsideDismiss(dialog)
	dialog.onclose = () => {
		controller.abort()
		dialog.remove()
	}
	document.body.append(dialog)
	dialog.showModal()
}

function changeSources(ids: ReadonlyMap<string, number>, enabled: boolean): void {
	updateSettings({
		sources: getSettings().sources.map((source) =>
			ids.has(source.id) ? { ...source, enabled } : source
		),
	})
	if (enabled) reading.restoreSince(ids)
}

function disableSelected(
	selected: ReadonlySet<string>,
	title: HTMLElement,
	feedback: HTMLElement,
	render: () => void
): void {
	const changed = new Map(
		reading
			.report(enabledIds())
			.entries.filter((e) => selected.has(e.id) && eligible(e))
			.map((e) => [e.id, e.since])
	)
	if (!changed.size) {
		render()
		title.tabIndex = -1
		title.focus()
		return
	}
	changeSources(changed, false)
	const undo = el('button', 'link-btn', m.order.undo)
	undo.type = 'button'
	undo.onclick = () => {
		changeSources(changed, true)
		feedback.replaceChildren(el('span', undefined, labels.restored))
		render()
		feedback.focus()
	}
	feedback.replaceChildren(
		el('span', undefined, message(labels.disabled, { n: changed.size })),
		undo
	)
	render()
	undo.focus()
}

export function frequencySection(): HTMLElement {
	const node = el('section', 'frequency')
	node.setAttribute('aria-labelledby', 'frequency-title')
	const title = el('h3', 'stats-heading', labels.title)
	title.id = 'frequency-title'
	const feedback = el('div', 'frequency-feedback')
	feedback.setAttribute('role', 'status')
	feedback.tabIndex = -1
	const render = () => {
		const { entries, ready, unlock, start } = reading.report(enabledIds())
		const read = entries.filter((e) => e.days > 0).length
		const total = el('p', 'stats-value', message(labels.total, { read, total: entries.length }))
		const period = ready
			? labels.window
			: message(labels.waiting, { start: date.format(start), date: date.format(unlock) })
		const help = el('details', 'stats-explainer')
		help.append(el('summary', undefined, labels.how), el('p', undefined, labels.explanation))
		node.replaceChildren(
			title,
			total,
			el('p', 'stats-note', period),
			summary(entries),
			breakdown(entries),
			help,
			feedback
		)
		if (!ready) return
		const candidates = entries.filter(eligible)
		if (!candidates.length) {
			node.append(el('p', 'stats-note', labels.empty))
			return
		}
		const button = el('button', 'secondary-btn', message(labels.review, { n: candidates.length }))
		button.type = 'button'
		button.setAttribute('aria-haspopup', 'dialog')
		button.onclick = () =>
			review(candidates, (selected) => disableSelected(selected, title, feedback, render))
		node.append(button)
	}
	render()
	return node
}
