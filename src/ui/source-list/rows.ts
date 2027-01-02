import type { SourceSetting } from '../../storage/settings-codecs.ts'

export function rowsOf(list: HTMLElement): HTMLElement[] {
	return Array.from(list.children).filter(
		(child): child is HTMLElement =>
			child.tagName === 'LI' && !child.classList.contains('src-group')
	)
}

export function readRows(rows: HTMLElement[]): SourceSetting[] {
	return rows.map((row) => ({
		enabled: row.querySelector<HTMLInputElement>('.check')?.checked === true,
		id: row.dataset.id ?? '',
	}))
}

export function placeRows(list: HTMLElement, sequence: HTMLElement[]): void {
	let anchor = list.firstElementChild
	if (!anchor) {
		list.append(...sequence)
		return
	}
	for (const child of sequence) {
		if (child === anchor) anchor = anchor.nextElementSibling
		else list.insertBefore(child, anchor)
	}
}
