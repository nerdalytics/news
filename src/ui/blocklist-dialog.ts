import { compileBlocklist } from '../blocklist'
import { peek } from '../cache'
import { getBlocklist, setBlocklist } from '../settings'
import { sourceById } from '../sources/index'
import { el, enableOutsideDismiss } from './dom'

let dialog: HTMLDialogElement | undefined
let sourceId = ''

export function parseKeywords(raw: string): string[] {
	return [
		...new Set(
			raw
				.split(/[\n,]/)
				.map((keyword) => keyword.trim())
				.filter(Boolean)
		),
	]
}

function render(): void {
	if (!dialog) return
	const source = sourceById(sourceId)
	const blocklist = getBlocklist(sourceId)
	const title = el('h2', undefined, `${source?.name ?? sourceId} blocklist`)
	title.id = 'blocklist-title'
	const hint = el(
		'p',
		undefined,
		'Keywords or phrases, one per line. Matching entries are dimmed and crossed out, like a blocked site. Matching is case-insensitive and checks both the title and the link.'
	)
	const keywords = el('textarea', 'blocklist-keywords')
	keywords.rows = 4
	keywords.value = blocklist.keywords.join('\n')
	keywords.placeholder = 'One keyword or phrase per line'
	keywords.setAttribute('aria-label', 'Blocklist keywords')
	const advanced = el('input', 'blocklist-advanced')
	advanced.type = 'text'
	advanced.value = blocklist.advanced
	advanced.placeholder = 'Optional regular expression (overrides keywords)'
	advanced.setAttribute('aria-label', 'Advanced regular expression')
	const preview = el('code', 'blocklist-preview')
	const count = el('p', 'blocklist-count')

	const updatePreview = (): void => {
		const pattern = compileBlocklist(parseKeywords(keywords.value), advanced.value)
		preview.textContent = pattern
			? `/${pattern.source}/${pattern.flags}`
			: advanced.value.trim() !== ''
				? 'Invalid regular expression'
				: 'No keywords yet'
		const items = peek(sourceId)?.items ?? []
		const matched = pattern
			? items.filter((item) => pattern.test(item.title) || pattern.test(item.url)).length
			: 0
		count.textContent = `${matched} of ${items.length} current entries match`
	}
	keywords.addEventListener('input', updatePreview)
	advanced.addEventListener('input', updatePreview)

	const save = el('button', 'primary-btn', 'Save blocklist')
	save.type = 'button'
	save.addEventListener('click', () => {
		setBlocklist(sourceId, {
			keywords: parseKeywords(keywords.value),
			advanced: advanced.value.trim(),
		})
		dialog?.close()
	})
	const cancel = el('button', 'link-btn', 'Cancel')
	cancel.type = 'button'
	cancel.addEventListener('click', () => dialog?.close())

	const body = el('div', 'action-body')
	body.append(title, hint, keywords, advanced, preview, count, save, cancel)
	dialog.replaceChildren(body)
	updatePreview()
}

function build(): HTMLDialogElement {
	const sheet = el('dialog', 'sheet action')
	sheet.setAttribute('aria-labelledby', 'blocklist-title')
	sheet.setAttribute('closedby', 'any')
	enableOutsideDismiss(sheet)
	document.body.append(sheet)
	return sheet
}

export function openBlocklistDialog(id: string): void {
	sourceId = id
	dialog ??= build()
	render()
	if (!dialog.open) dialog.showModal()
}
