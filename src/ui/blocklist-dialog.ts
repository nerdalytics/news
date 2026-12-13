import { compileBlocklist } from '../blocklist'
import { peek } from '../cache'
import { getBlocklist, parseBlockedMode, setBlocklist } from '../settings'
import { sourceById } from '../sources/index'
import { blockedModeSelect } from './blocked-mode-select'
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
		'Enter one keyword or phrase per line. Matching ignores case and checks the title and the link.'
	)
	hint.id = 'blocklist-hint'
	const keywordsLabel = el('label', 'blocklist-label', 'Blocklist keywords')
	keywordsLabel.htmlFor = 'blocklist-keywords'
	const keywords = el('textarea', 'blocklist-keywords')
	keywords.id = 'blocklist-keywords'
	keywords.rows = 4
	keywords.value = blocklist.keywords.join('\n')
	keywords.placeholder = 'One keyword or phrase per line'
	keywords.setAttribute('aria-describedby', hint.id)
	const advancedLabel = el('label', 'blocklist-label', 'Advanced regular expression')
	advancedLabel.htmlFor = 'blocklist-advanced'
	const advancedHint = el(
		'p',
		'blocklist-field-hint',
		'Optional. Overrides the keywords while set. Clear it to use your keywords again.'
	)
	advancedHint.id = 'blocklist-advanced-hint'
	const advanced = el('input', 'blocklist-advanced')
	advanced.id = 'blocklist-advanced'
	advanced.type = 'text'
	advanced.value = blocklist.advanced
	advanced.placeholder = 'Optional regular expression (overrides keywords)'
	advanced.setAttribute('aria-describedby', 'blocklist-advanced-hint blocklist-error')
	advanced.setAttribute('autocapitalize', 'none')
	advanced.setAttribute('autocorrect', 'off')
	advanced.spellcheck = false
	const error = el('p', 'blocklist-error')
	error.id = 'blocklist-error'
	error.setAttribute('role', 'status')
	const preview = el('code', 'blocklist-preview')
	const count = el('p', 'blocklist-count')
	count.setAttribute('role', 'status')
	const modeRow = el('label', 'select-row')
	const mode = blockedModeSelect(blocklist.mode)
	modeRow.append(el('span', undefined, 'Matching entries'), mode)

	const updatePreview = (): boolean => {
		const pattern = compileBlocklist(parseKeywords(keywords.value), advanced.value)
		const invalid = advanced.value.trim() !== '' && !pattern
		const message = invalid
			? 'Enter a valid regular expression, or clear this field to use your keywords.'
			: ''
		advanced.setCustomValidity(message)
		advanced.setAttribute('aria-invalid', String(invalid))
		error.textContent = message
		preview.textContent = pattern
			? `/${pattern.source}/${pattern.flags}`
			: invalid
				? 'Invalid regular expression'
				: 'No keywords yet'
		const items = peek(sourceId)?.items ?? []
		const matched = pattern
			? items.filter((item) => pattern.test(item.title) || pattern.test(item.url)).length
			: 0
		count.textContent = invalid
			? 'Preview unavailable until the regular expression is valid.'
			: `${matched} of ${items.length} current entries match`
		return !invalid
	}
	keywords.addEventListener('input', updatePreview)
	advanced.addEventListener('input', updatePreview)

	const save = el('button', 'primary-btn', 'Save blocklist')
	save.type = 'button'
	save.addEventListener('click', () => {
		if (!updatePreview()) {
			advanced.focus()
			return
		}
		setBlocklist(sourceId, {
			keywords: parseKeywords(keywords.value),
			advanced: advanced.value.trim(),
			mode: parseBlockedMode(mode.value),
		})
		dialog?.close()
	})
	const cancel = el('button', 'link-btn', 'Cancel')
	cancel.type = 'button'
	cancel.addEventListener('click', () => dialog?.close())

	const body = el('div', 'action-body')
	body.append(
		title,
		hint,
		keywordsLabel,
		keywords,
		advancedLabel,
		advancedHint,
		advanced,
		error,
		preview,
		count,
		modeRow,
		save,
		cancel
	)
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

export function openBlocklistDialog(id: string): HTMLDialogElement {
	sourceId = id
	if (!dialog?.isConnected) dialog = build()
	render()
	if (!dialog.open) dialog.showModal()
	return dialog
}
