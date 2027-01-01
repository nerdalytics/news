export function required<T>(value: T, description = 'fixture value'): NonNullable<T> {
	if (value === undefined || value === null) throw new Error(`Missing ${description}`)
	return value
}

export function requiredElement<K extends keyof HTMLElementTagNameMap>(
	selector: K,
	root?: ParentNode
): HTMLElementTagNameMap[K]
export function requiredElement<T extends Element = Element>(selector: string, root?: ParentNode): T
export function requiredElement(selector: string, root: ParentNode = document): Element {
	return required(root.querySelector(selector), `element matching ${selector}`)
}
