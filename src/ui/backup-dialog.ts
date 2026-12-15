import { describeBackup, exportBackup, parseBackup, restoreBackup } from '../backup'
import { dialogCloseButton, el, enableOutsideDismiss } from './dom'

function downloadBackup(): void {
	const blob = new Blob([exportBackup()], { type: 'application/json' })
	const link = el('a')
	link.href = URL.createObjectURL(blob)
	link.download = `TheNews-${new Date().toISOString().slice(0, 10)}.json`
	document.body.append(link)
	link.click()
	link.remove()
	setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
}

export function openBackupDialog(): HTMLDialogElement {
	const sheet = el('dialog', 'sheet action')
	sheet.setAttribute('aria-labelledby', 'backup-title')
	sheet.setAttribute('closedby', 'any')
	enableOutsideDismiss(sheet)
	const body = el('div', 'action-body')
	const title = el('h2', undefined, 'Back up & restore')
	title.id = 'backup-title'
	const explanation = el(
		'p',
		undefined,
		'Save your sources, settings, filters, reading history and statistics in a private file. It includes article URLs. Keep it somewhere safe.'
	)
	const save = el('button', 'primary-btn', 'Export your data')
	const choose = el('button', 'secondary-btn', 'Import a backup')
	const file = el('input')
	file.type = 'file'
	file.accept = '.json,application/json'
	file.hidden = true
	const status = el('p')
	status.setAttribute('role', 'status')
	const restore = el('button', 'warning-btn', 'Replace my data')
	restore.hidden = true
	let pending = ''
	save.onclick = () => {
		try {
			downloadBackup()
		} catch {
			status.textContent =
				'Could not export a complete backup. Check that this browser allows storage and that you have saved data.'
			restore.hidden = true
		}
	}
	choose.onclick = () => {
		file.value = ''
		file.click()
	}
	file.onchange = async () => {
		restore.hidden = true
		const selected = file.files?.[0]
		if (!selected) return
		choose.disabled = true
		try {
			pending = await selected.text()
			const summary = describeBackup(parseBackup(pending))
			status.textContent = `${summary}. Restoring this file replaces your current settings and reading history. Export a copy first to keep them.`
			restore.hidden = false
		} catch {
			status.textContent = 'Choose a valid TheNews backup. Nothing has changed.'
		} finally {
			choose.disabled = false
		}
	}
	restore.onclick = () => {
		try {
			restoreBackup(pending)
			location.replace(location.pathname)
		} catch (error) {
			status.textContent = error instanceof Error ? error.message : 'Could not restore this file.'
			restore.hidden = true
		}
	}
	body.append(
		title,
		explanation,
		save,
		choose,
		file,
		status,
		restore,
		dialogCloseButton(sheet, 'link-btn', 'Close')
	)
	sheet.append(body)
	sheet.onclose = () => sheet.remove()
	document.body.append(sheet)
	sheet.showModal()
	return sheet
}
