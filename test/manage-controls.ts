export function sheet(): HTMLDialogElement {
	const dialog = document.querySelector<HTMLDialogElement>('dialog.sheet')
	if (!dialog) throw new Error('manage sheet not in the document')
	return dialog
}

export function row(id: string): HTMLElement {
	const node = sheet().querySelector<HTMLElement>(`.src[data-id="${id}"]`)
	if (!node) throw new Error(`source row ${id} not rendered`)
	return node
}

export function switchInput(label: string): HTMLInputElement {
	const rows = Array.from(sheet().querySelectorAll<HTMLElement>('.switch-row'))
	const match = rows.find((node) => node.textContent?.includes(label))
	const input = match?.querySelector<HTMLInputElement>('input.switch')
	if (!input) throw new Error(`switch ${label} not rendered`)
	return input
}

export function swipeSelect(label: string): HTMLSelectElement {
	const rows = Array.from(sheet().querySelectorAll<HTMLElement>('.select-row'))
	const match = rows.find((node) => node.textContent?.includes(label))
	const select = match?.querySelector<HTMLSelectElement>('select')
	if (!select) throw new Error(`swipe select ${label} not rendered`)
	return select
}

export function setChecked(input: HTMLInputElement, checked: boolean): void {
	input.checked = checked
	input.dispatchEvent(new Event('change', { bubbles: true }))
}
