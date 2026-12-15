import type { Platform } from '../launch'
import { dialogCloseButton, el, enableOutsideDismiss } from './dom'

export function showInstall(platform: Platform): Promise<void> {
	const dialog = el('dialog', 'sheet action')
	dialog.setAttribute('aria-labelledby', 'install-title')
	dialog.setAttribute('closedby', 'any')
	enableOutsideDismiss(dialog)
	const body = el('div', 'action-body install')
	const title = el('h2', undefined, 'Add TheNews to your device')
	title.id = 'install-title'
	body.append(
		title,
		el(
			'p',
			undefined,
			'You’re on the reader page. Add this page now, then open the new icon to choose your sources.'
		)
	)
	const addSteps = (device: string, steps: string[]) => {
		const list = el('ol')
		for (const step of steps) list.append(el('li', undefined, step))
		body.append(el('h3', undefined, device), list)
	}
	if (platform === 'apple') {
		addSteps('iPhone and iPad', [
			'In Safari, tap Share. You may find it in the page menu.',
			'Choose Add to Home Screen.',
			'Turn on Open as Web App and tap Add.',
		])
		addSteps('Mac', ['In Safari, choose File → Add to Dock.', 'Confirm the name and click Add.'])
		body.append(
			el(
				'p',
				undefined,
				'Already reading in Safari? Export your data before switching. A new web app has separate reading history. Keep your existing icon if you already use one.'
			)
		)
	} else {
		addSteps('Android', [
			'Open this page in Chrome and tap the ⋮ menu.',
			'Choose Install and create shortcut or Add to Home screen.',
			'Select Install or Create shortcut, then confirm.',
		])
	}
	body.append(dialogCloseButton(dialog, 'primary-btn', 'Continue in this browser'))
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
