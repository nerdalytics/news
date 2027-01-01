import {
	describeBackup,
	exportBackup,
	MAX_BACKUP_BYTES,
	parseBackup,
	restoreBackup,
} from '../backup.ts'
import { m, message } from '../i18n/index.ts'
import { currentPage } from '../project.ts'
import { dialogCloseButton, el, enableOutsideDismiss } from './dom.ts'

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

function bindBackupActions(
	save: HTMLButtonElement,
	choose: HTMLButtonElement,
	file: HTMLInputElement,
	status: HTMLElement,
	restore: HTMLButtonElement
) {
	let pending = ''
	save.onclick = () => {
		try {
			downloadBackup()
		} catch {
			status.textContent = m.backup.exportError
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
			if (selected.size > MAX_BACKUP_BYTES) throw new Error(m.backup.invalid)
			pending = await selected.text()
			const summary = describeBackup(parseBackup(pending))
			status.textContent = message(m.backup.warning, { summary })
			restore.hidden = false
		} catch {
			status.textContent = m.backup.invalid
		} finally {
			choose.disabled = false
		}
	}
	restore.onclick = () => {
		try {
			restoreBackup(pending)
			location.replace(currentPage())
		} catch (error) {
			status.textContent =
				error instanceof Error && [m.backup.failed, m.backup.interrupted].includes(error.message)
					? error.message
					: m.backup.restoreError
			restore.hidden = true
		}
	}
}

export function openBackupDialog(): HTMLDialogElement {
	const sheet = el('dialog', 'sheet action')
	sheet.setAttribute('aria-labelledby', 'backup-title')
	sheet.setAttribute('closedby', 'any')
	enableOutsideDismiss(sheet)
	const body = el('div', 'action-body')
	const title = el('h2', undefined, m.backup.title)
	title.id = 'backup-title'
	const explanation = el('p', undefined, m.backup.description)
	const save = el('button', 'primary-btn', m.backup.exportData)
	const choose = el('button', 'secondary-btn', m.backup.importData)
	const file = el('input')
	file.type = 'file'
	file.accept = '.json,application/json'
	file.hidden = true
	const status = el('p')
	status.setAttribute('role', 'status')
	const restore = el('button', 'warning-btn', m.backup.replace)
	restore.hidden = true
	bindBackupActions(save, choose, file, status, restore)
	body.append(
		title,
		explanation,
		save,
		choose,
		file,
		status,
		restore,
		dialogCloseButton(sheet, 'link-btn', m.common.close)
	)
	sheet.append(body)
	sheet.onclose = () => sheet.remove()
	document.body.append(sheet)
	sheet.showModal()
	return sheet
}
