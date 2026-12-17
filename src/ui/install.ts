import { m } from '../i18n/index.ts'
import type { Platform } from '../launch.ts'
import { dialogCloseButton, el, enableOutsideDismiss } from './dom.ts'

export function showInstall(platform: Platform): Promise<void> {
	const dialog = el('dialog', 'sheet action')
	dialog.setAttribute('aria-labelledby', 'install-title')
	dialog.setAttribute('closedby', 'any')
	enableOutsideDismiss(dialog)
	const body = el('div', 'action-body install')
	const title = el('h2', undefined, m.install.title)
	title.id = 'install-title'
	body.append(title, el('p', undefined, m.install.intro))
	const addSteps = (device: string, steps: string[]) => {
		const list = el('ol')
		for (const step of steps) list.append(el('li', undefined, step))
		body.append(el('h3', undefined, device), list)
	}
	if (platform === 'apple') {
		addSteps(m.install.mobile, [m.install.share, m.install.home, m.install.add])
		addSteps('Mac', [m.install.dock, m.install.confirm])
		body.append(el('p', undefined, m.install.history))
	} else {
		addSteps('Android', [m.install.menu, m.install.shortcut, m.install.confirmShortcut])
	}
	body.append(dialogCloseButton(dialog, 'primary-btn', m.install.continue))
	dialog.append(body)
	document.body.append(dialog)
	return new Promise((resolve) => {
		dialog.onclose = () => {
			dialog.remove()
			resolve()
		}
		dialog.showModal()
	})
}
