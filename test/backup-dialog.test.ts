import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { exportBackup, MAX_BACKUP_BYTES } from '../src/backup.ts'
import { readCookie, replaceCookie } from '../src/cookies.ts'
import { m } from '../src/i18n/index.ts'
import { openBackupDialog } from '../src/ui/backup-dialog.ts'
import { required, requiredElement } from './required.ts'

beforeEach(() => {
	HTMLDialogElement.prototype.showModal = function () {
		this.open = true
	}
	replaceCookie('thenews_sources', 'hn')
})

afterEach(() => {
	vi.unstubAllGlobals()
	vi.restoreAllMocks()
	vi.useRealTimers()
	replaceCookie('thenews_sources', null)
	document.body.replaceChildren()
	localStorage.clear()
})

function importer() {
	const sheet = openBackupDialog()
	const input = requiredElement('input', sheet)
	const status = requiredElement('[role=status]', sheet)
	const restore = requiredElement<HTMLButtonElement>('.warning-btn', sheet)
	const choose = requiredElement<HTMLButtonElement>('.secondary-btn', sheet)
	async function select(file: Pick<File, 'size' | 'text'>) {
		Object.defineProperty(input, 'files', { value: [file], configurable: true })
		input.dispatchEvent(new Event('change'))
		await vi.waitUntil(() => !choose.disabled)
	}
	return { select, status, restore, input, choose, sheet }
}

it('opens the file picker, handles cancellation and removes the closed dialog', () => {
	const { input, choose, sheet, restore } = importer()
	const pick = vi.spyOn(input, 'click').mockImplementation(() => undefined)
	choose.click()
	expect(pick).toHaveBeenCalledOnce()
	input.dispatchEvent(new Event('change'))
	expect(choose.disabled).toBe(false)
	expect(restore.hidden).toBe(true)
	sheet.dispatchEvent(new Event('close'))
	expect(sheet.isConnected).toBe(false)
})

it('warns about an export failure and withdraws a pending restore', async () => {
	const { select, sheet, status, restore } = importer()
	await select(new File([exportBackup()], 'saved.json'))
	expect(restore.hidden).toBe(false)
	localStorage.setItem('thenews:read:v1', 'invalid')
	requiredElement<HTMLButtonElement>('.primary-btn', sheet).click()
	expect(status.textContent).toBe(m.backup.exportError)
	expect(restore.hidden).toBe(true)
})

it.each(['rollback', 'interrupted'] as const)(
	'reports a storage failure during import (%s)',
	async (mode) => {
		const replace = vi.fn()
		vi.stubGlobal('location', { ...location, replace })
		const { select, status, restore } = importer()
		localStorage.setItem('thenews:read:v1', '["https://example.org/new"]')
		await select(new File([exportBackup()], 'saved.json'))
		localStorage.setItem('thenews:read:v1', '["https://example.org/old"]')
		const full = () => {
			throw new Error('Storage full')
		}
		const write = vi.spyOn(Storage.prototype, 'setItem')
		if (mode === 'rollback') write.mockImplementationOnce(full)
		else write.mockImplementation(full)
		restore.click()
		expect(status.textContent).toBe(mode === 'rollback' ? m.backup.failed : m.backup.interrupted)
		expect(restore.hidden).toBe(true)
		expect(replace).not.toHaveBeenCalled()
	}
)

it('previews a backup without writing and reloads only after confirmation', async () => {
	const replace = vi.fn()
	vi.stubGlobal('location', { ...location, pathname: '/news/app/', replace })
	const { select, status, restore } = importer()
	const backup = new File([exportBackup()], 'saved.json')
	replaceCookie('thenews_sources', 'wired.github')
	expect(restore.hidden).toBe(true)
	await select(backup)
	expect(status.textContent).toContain('1 enabled source')
	expect(readCookie('thenews_sources')).toBe('wired.github')
	expect(replace).not.toHaveBeenCalled()
	expect(restore.hidden).toBe(false)
	restore.click()
	expect(readCookie('thenews_sources')).toBe('hn')
	expect(replace).toHaveBeenCalledExactlyOnceWith('/news/app/')
})

it('withdraws confirmation after a bad selection and rejects oversized files before reading', async () => {
	const { select, status, restore } = importer()
	await select(new File([exportBackup()], 'saved.json'))
	expect(restore.hidden).toBe(false)
	await select(new File(['{}'], 'bad.json'))
	expect(restore.hidden).toBe(true)
	expect(status.textContent).toBe(m.backup.invalid)
	const text = vi.fn()
	await select({ size: MAX_BACKUP_BYTES + 1, text })
	expect(text).not.toHaveBeenCalled()
	expect(restore.hidden).toBe(true)
	expect(readCookie('thenews_sources')).toBe('hn')
})

it('downloads a JSON snapshot and releases its temporary URL after a minute', async () => {
	vi.useFakeTimers()
	vi.setSystemTime(new Date('2026-12-17T10:00:00Z'))
	const create = vi.fn((_blob: Blob) => 'blob:backup')
	const revoke = vi.fn()
	vi.stubGlobal(
		'URL',
		class extends URL {
			static override createObjectURL = create
			static override revokeObjectURL = revoke
		}
	)
	const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
	requiredElement<HTMLButtonElement>('.primary-btn', openBackupDialog()).click()
	expect(click).toHaveBeenCalledOnce()
	expect(click.mock.contexts[0]).toMatchObject({
		download: 'TheNews-2026-12-17.json',
		href: 'blob:backup',
		isConnected: false,
	})
	const blob = required(create.mock.calls[0])[0]
	expect(blob.type).toBe('application/json')
	expect(JSON.parse(await blob.text()).preferences.thenews_sources).toBe('hn')
	expect(revoke).not.toHaveBeenCalled()
	vi.advanceTimersByTime(60_000)
	expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:backup')
})
