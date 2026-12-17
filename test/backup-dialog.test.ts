import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { exportBackup, MAX_BACKUP_BYTES } from '../src/backup'
import { readCookie, replaceCookie } from '../src/cookies'
import { m } from '../src/i18n'
import { openBackupDialog } from '../src/ui/backup-dialog'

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
	const input = sheet.querySelector('input')!
	const status = sheet.querySelector('[role=status]')!
	const restore = sheet.querySelector<HTMLButtonElement>('.warning-btn')!
	const choose = sheet.querySelector<HTMLButtonElement>('.secondary-btn')!
	async function select(file: Pick<File, 'size' | 'text'>) {
		Object.defineProperty(input, 'files', { value: [file], configurable: true })
		input.dispatchEvent(new Event('change'))
		await vi.waitFor(() => expect(choose.disabled).toBe(false))
	}
	return { select, status, restore }
}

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
	const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
	openBackupDialog().querySelector<HTMLButtonElement>('.primary-btn')!.click()
	expect(click).toHaveBeenCalledOnce()
	expect(click.mock.contexts[0]).toMatchObject({
		download: 'TheNews-2026-12-17.json',
		href: 'blob:backup',
		isConnected: false,
	})
	const blob = create.mock.calls[0]![0]
	expect(blob.type).toBe('application/json')
	expect(JSON.parse(await blob.text()).preferences.thenews_sources).toBe('hn')
	expect(revoke).not.toHaveBeenCalled()
	vi.advanceTimersByTime(60_000)
	expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:backup')
})
