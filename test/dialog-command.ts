import { expect } from 'vitest'

export function invokeClose(button: HTMLButtonElement): void {
	expect(button.command).toBe('close')
	expect(button.type).toBe('button')
	const target = button.commandForElement
	if (!(target instanceof HTMLDialogElement)) throw new Error('Missing dialog command target')
	target.close()
}
