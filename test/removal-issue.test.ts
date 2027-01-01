import { expect, it } from 'vitest'
import { issueBody } from '../scripts/removal-issue.mjs'
import { hostedSources } from '../src/sources/index.ts'

function instructions(id: string) {
	return issueBody({
		id,
		name: id,
		workflow: { name: id, html_url: 'example' },
		failures: [{ created_at: 'today', html_url: 'example' }],
		days: 3,
	})
}

it.each([
	['lobsters', 'hosted-json-probes'],
	['devhunt', 'hosted-json-probes'],
	['wired', 'hosted-probes'],
	['smollaunch', 'hosted-retries'],
])('names the test containing the %s probe', (id, file) => {
	expect(instructions(id)).toContain(`test/${file}.test.ts`)
})

it('locates the catalogue and probe for each hosted source without fetching it', () => {
	for (const { id } of hostedSources()) {
		const details = instructions(id)
		expect(details, id).not.toContain('`src/sources/`')
		expect(details, id).not.toContain('hosted-*.test.ts')
	}
})

it('suggests a directory search for a source without a matching declaration or test', () => {
	const details = instructions('unknownsource')
	expect(details).toContain('`src/sources/`')
	expect(details).toContain('`test/hosted-*.test.ts`')
})
