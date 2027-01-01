import { compileBlocklist } from '../blocklist.ts'
import { peek } from '../cache.ts'
import { m, message } from '../i18n/index.ts'
import { getBlocklist, setBlocklist } from '../settings.ts'
import { sourceById } from '../sources/index.ts'
import { MAX_EXPRESSION, MAX_KEYWORDS, parseBlockedMode } from '../storage/settings-codecs.ts'
import { plainText } from '../validation.ts'
import { ageRangeControl } from './age-range.ts'
import { blockedModeSelect } from './blocked-mode-select.ts'
import { dialogCloseButton, el, enableOutsideDismiss } from './dom.ts'

const SEPARATORS_PATTERN = /[\n,]/

let dialog: HTMLDialogElement | undefined

export function parseKeywords(raw: string): string[] {
	return [...new Set(raw.split(SEPARATORS_PATTERN).map(plainText).filter(Boolean))]
}

function advancedFilter(value: string) {
	const advancedLabel = el('label', 'blocklist-label', m.blocklist.advanced)
	advancedLabel.htmlFor = 'blocklist-advanced'
	const advancedHint = el('p', 'blocklist-field-hint', m.blocklist.descriptionAdvanced)
	advancedHint.id = 'blocklist-advanced-hint'
	const advanced = el('input', 'blocklist-advanced')
	advanced.id = 'blocklist-advanced'
	advanced.type = 'text'
	advanced.maxLength = MAX_EXPRESSION
	advanced.value = value
	advanced.placeholder = m.blocklist.optional
	advanced.setAttribute('aria-describedby', 'blocklist-advanced-hint blocklist-error')
	advanced.setAttribute('autocapitalize', 'none')
	advanced.setAttribute('autocorrect', 'off')
	advanced.spellcheck = false
	return { input: advanced, nodes: [advancedLabel, advancedHint, advanced] }
}

function filterFields(blocklist: ReturnType<typeof getBlocklist>) {
	const hint = el('p', 'blocklist-field-hint', m.blocklist.description)
	hint.id = 'blocklist-hint'
	const keywordsLabel = el('label', 'blocklist-label', m.blocklist.keywords)
	keywordsLabel.htmlFor = 'blocklist-keywords'
	const keywords = el('textarea', 'blocklist-keywords')
	keywords.id = 'blocklist-keywords'
	keywords.rows = 4
	keywords.maxLength = MAX_KEYWORDS
	keywords.value = blocklist.keywords.join('\n')
	keywords.placeholder = m.blocklist.placeholder
	keywords.setAttribute('aria-describedby', hint.id)
	const { input: advanced, nodes } = advancedFilter(blocklist.advanced)
	const error = el('p', 'blocklist-error')
	error.id = 'blocklist-error'
	error.setAttribute('role', 'status')
	const preview = el('code', 'blocklist-preview')
	const count = el('p', 'blocklist-count')
	count.setAttribute('role', 'status')

	return {
		nodes: [keywordsLabel, hint, keywords, ...nodes, error, preview, count],
		keywords,
		advanced,
		error,
		preview,
		count,
	}
}

function bindPreview(fields: ReturnType<typeof filterFields>, id: string) {
	const { keywords, advanced, error, preview, count } = fields
	const updatePreview = (): boolean => {
		const pattern = compileBlocklist(parseKeywords(keywords.value), advanced.value)
		const invalid = advanced.value.trim() !== '' && !pattern
		const validation = invalid ? m.blocklist.validation : ''
		advanced.setCustomValidity(validation)
		advanced.setAttribute('aria-invalid', String(invalid))
		error.textContent = validation
		preview.hidden = !pattern && !invalid
		count.hidden = preview.hidden
		preview.textContent = pattern ? `/${pattern.source}/${pattern.flags}` : m.blocklist.invalid
		const items = peek(id)?.items ?? []
		const matched = pattern
			? items.filter((item) => pattern.test(item.title) || pattern.test(item.url)).length
			: 0
		count.textContent = invalid
			? m.blocklist.preview
			: message(m.blocklist.count, { matched, total: items.length })
		return !invalid
	}
	keywords.addEventListener('input', updatePreview)
	advanced.addEventListener('input', updatePreview)

	return updatePreview
}

function render(sourceId: string): void {
	if (!dialog) return
	const source = sourceById(sourceId)
	const blocklist = getBlocklist(sourceId)
	const title = el('h2', undefined, message(m.blocklist.title, { name: source?.name ?? sourceId }))
	title.id = 'blocklist-title'
	const age = ageRangeControl(blocklist.age, peek(sourceId)?.items ?? [])
	const fields = filterFields(blocklist)
	const { keywords, advanced } = fields
	const updatePreview = bindPreview(fields, sourceId)
	const modeRow = el('label', 'select-row')
	const mode = blockedModeSelect(blocklist.mode)
	modeRow.append(el('span', undefined, m.blocklist.matching), mode)

	const save = el('button', 'primary-btn', m.blocklist.save)
	save.type = 'button'
	save.addEventListener('click', () => {
		if (!updatePreview()) {
			advanced.focus()
			return
		}
		const range = age.value()
		setBlocklist(sourceId, {
			keywords: parseKeywords(keywords.value),
			advanced: advanced.value.trim(),
			mode: parseBlockedMode(mode.value),
			...(range && { age: range }),
		})
		dialog?.close()
	})
	const cancel = dialogCloseButton(dialog, 'link-btn', m.common.cancel)

	const body = el('div', 'action-body filter-body')
	body.append(title, age.group, ...fields.nodes, modeRow)
	const actions = el('div', 'filter-actions')
	actions.append(cancel, save)
	dialog.replaceChildren(body, actions)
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
	if (!dialog?.isConnected) dialog = build()
	render(id)
	if (!dialog.open) dialog.showModal()
	return dialog
}
