export function invokeClose(button: HTMLButtonElement): void {
	if (button.command !== 'close') throw new Error('Expected the close command')
	if (button.type !== 'button') throw new Error('Expected a button without form submission')
	const target = button.commandForElement
	if (!(target instanceof HTMLDialogElement)) throw new Error('Missing dialog command target')
	target.close()
}
