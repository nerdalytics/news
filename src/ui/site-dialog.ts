import { m, message } from '../i18n/index.ts'
import { reading } from '../reading/source-history.ts'
import { getSettings, isBlocked, isFavorite, setBlocked, setFavorite } from '../settings.ts'
import { HEAT, recordHeat } from '../temperature.ts'
import { dialogCloseButton, el, enableOutsideDismiss } from './dom.ts'

let dialog: HTMLDialogElement | undefined
let site = ''
let sourceId: string | undefined

function render(): void {
	if (!dialog) return
	const favorite = isFavorite(site)
	const blocked = isBlocked(site)
	const title = el('h2', undefined, site)
	title.id = 'site-title'
	const hides = getSettings().blockedMode === 'hide'
	const text = favorite
		? m.sites.favorite
		: blocked
			? hides
				? m.sites.hidden
				: m.sites.dimmed
			: hides
				? m.sites.hideHelp
				: m.sites.dimHelp
	const favToggle = el(
		'button',
		'primary-btn',
		message(favorite ? m.sites.remove : m.sites.add, { site })
	)
	favToggle.type = 'button'
	favToggle.addEventListener('click', () => {
		setFavorite(site, !favorite)
		if (sourceId && isFavorite(site)) reading.read(sourceId)
		if (sourceId) recordHeat(sourceId, isFavorite(site) ? HEAT.favorite : -HEAT.favorite)
		dialog?.close()
	})
	const blockToggle = el(
		'button',
		'secondary-btn',
		message(blocked ? m.sites.unblock : m.sites.block, { site })
	)
	blockToggle.type = 'button'
	blockToggle.addEventListener('click', () => {
		setBlocked(site, !blocked)
		if (sourceId) recordHeat(sourceId, isBlocked(site) ? HEAT.block : -HEAT.block)
		dialog?.close()
	})
	const cancel = dialogCloseButton(dialog, 'link-btn', m.common.cancel)
	const body = el('div', 'action-body')
	body.append(title, el('p', undefined, text), favToggle, blockToggle, cancel)
	dialog.replaceChildren(body)
}

function build(): HTMLDialogElement {
	const sheet = el('dialog', 'sheet action')
	sheet.setAttribute('aria-labelledby', 'site-title')
	sheet.setAttribute('closedby', 'any')
	enableOutsideDismiss(sheet)
	document.body.append(sheet)
	return sheet
}

export function openSiteDialog(host: string, source?: string): void {
	site = host
	sourceId = source
	dialog ??= build()
	render()
	if (!dialog.open) dialog.showModal()
}
