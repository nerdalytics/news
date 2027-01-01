import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { hostedSources } from '../src/sources/index.ts'

const argv = process.argv
const log = vi.fn(() => true)
const error = vi.fn(() => true)
let directory: string
let output: string

beforeEach(async () => {
	directory = await mkdtemp(join(tmpdir(), 'source-command-'))
	output = join(directory, 'feed.json')
	vi.stubEnv('PRODUCTHUNT_TOKEN', 'fixture')
	vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
	vi.spyOn(process.stdout, 'write').mockImplementation(log.mockClear())
	vi.spyOn(process.stderr, 'write').mockImplementation(error.mockClear())
	vi.spyOn(process, 'exit').mockImplementation((code) => {
		throw new Error(`exit ${code}`)
	})
})

afterEach(async () => {
	process.argv = argv
	vi.restoreAllMocks()
	vi.unstubAllEnvs()
	vi.unstubAllGlobals()
	vi.resetModules()
	await rm(directory, { recursive: true, force: true })
})

async function run(...args: string[]) {
	process.argv = [process.execPath, 'scripts/hosted/run.mjs', ...args]
	await import('../scripts/hosted/run.mjs')
}

it.each([{ args: [] }, { args: ['wired'] }, { args: ['../wired', 'feed.json'] }])(
	'rejects invalid arguments $args before fetching',
	async ({ args }) => {
		await expect(run(...args)).rejects.toThrow('exit 2')
		expect(error).toHaveBeenCalledWith(expect.stringContaining('Usage:'))
		expect(fetch).not.toHaveBeenCalled()
	}
)

it.each(hostedSources().map(({ id }) => id))(
	'reports a fetch failure for %s and preserves its last feed',
	async (id) => {
		await writeFile(output, 'previous')
		await expect(run(id, output)).rejects.toThrow('exit 1')
		expect(error).toHaveBeenCalledExactlyOnceWith(`${id}: offline\n`)
		expect(log).not.toHaveBeenCalled()
		expect(await readFile(output, 'utf8')).toBe('previous')
	}
)

it('publishes the selected feed as JSON and reports its item count', async () => {
	const articles = Array.from(
		{ length: 5 },
		(_, i) => `<item><title>Article ${i}</title><link>https://example.org/${i}</link></item>`
	)
	vi.mocked(fetch).mockResolvedValueOnce(
		new Response(`<rss><channel>${articles.join('')}</channel></rss>`)
	)
	await run('wired', output)
	expect(fetch).toHaveBeenCalledExactlyOnceWith('https://www.wired.com/feed/rss', expect.anything())
	const feed = JSON.parse(await readFile(output, 'utf8'))
	expect(feed.source).toBe('wired')
	expect(feed.items).toHaveLength(5)
	expect(feed.items[0]).toMatchObject({ title: 'Article 0', url: 'https://example.org/0' })
	expect(log).toHaveBeenCalledExactlyOnceWith(`wired: wrote 5 entries to ${output}\n`)
	expect(error).not.toHaveBeenCalled()
})
