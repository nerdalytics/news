import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'

const script = resolve(import.meta.dirname, '../scripts/adr.sh')
const root = mkdtempSync(join(tmpdir(), 'adr-test-'))

afterAll(() => {
	rmSync(root, { recursive: true, force: true })
})

let seq = 0

function adr(number: string, slug: string, status: string, decision: readonly string[]): string {
	const bullets = decision.map((line) => `- ${line}`).join('\n')
	return `# ${number}. ${slug}\n\nStatus: ${status}\n\n## Context\n\nWhy.\n\n## Decision\n\n${bullets}\n\n## Consequences\n\nWhat follows.\n`
}

function folder(files: Record<string, string>): string {
	const dir = join(root, `case-${seq++}`)
	mkdirSync(join(dir, 'adr'), { recursive: true })
	for (const [name, content] of Object.entries(files)) {
		writeFileSync(join(dir, 'adr', name), content)
	}
	return dir
}

function run(dir: string, mode: string): { code: number; out: string } {
	try {
		return {
			code: 0,
			out: execFileSync('sh', [script, mode], { cwd: dir, encoding: 'utf8', stdio: 'pipe' }),
		}
	} catch (error) {
		const failure = error as { status?: number; stdout?: string; stderr?: string }
		return { code: failure.status ?? 1, out: `${failure.stdout ?? ''}${failure.stderr ?? ''}` }
	}
}

const accepted = adr('0001', 'first', 'Accepted', ['keep this'])

describe('scripts/adr.sh accepted list', () => {
	it('lists accepted decisions and leaves retired ones out', () => {
		const dir = folder({
			'0001-first.md': accepted,
			'0002-second.md': adr('0002', 'second', 'Superseded by ADR 0003', ['still stands']),
			'0003-third.md': adr('0003', 'third', 'Accepted', ['new rule']).replace(
				'## Decision',
				'Supersedes ADR 0002\n\n## Decision'
			),
		})
		expect(run(dir, '').out).toBe('0001  first\n0003  third\n')
	})
})

describe('scripts/adr.sh --check decision links', () => {
	it('passes a consistent folder', () => {
		const dir = folder({ '0001-first.md': accepted })
		expect(run(dir, '--check').code).toBe(0)
	})

	it('passes a superseded ADR with historical decision bullets and a backlink', () => {
		const dir = folder({
			'0001-first.md': adr('0001', 'first', 'Superseded by ADR 0002', ['still stands']),
			'0002-second.md': adr('0002', 'second', 'Accepted', ['new rule']).replace(
				'## Decision',
				'Supersedes ADR 0001\n\n## Decision'
			),
		})
		expect(run(dir, '--check').code).toBe(0)
	})

	it('passes a replaced ADR that keeps no decision bullets', () => {
		const dir = folder({
			'0001-first.md': adr('0001', 'first', 'Replaced by ADR 0002', []),
			'0002-second.md': adr('0002', 'second', 'Accepted', ['new rule']).replace(
				'## Decision',
				'Replaces ADR 0001\n\n## Decision'
			),
		})
		expect(run(dir, '--check').code).toBe(0)
	})

	it('fails when the successor does not name the retired ADR back', () => {
		const dir = folder({
			'0001-first.md': adr('0001', 'first', 'Superseded by ADR 0002', ['still stands']),
			'0002-second.md': adr('0002', 'second', 'Accepted', ['new rule']),
		})
		const result = run(dir, '--check')
		expect(result.code).toBe(1)
		expect(result.out).toContain('must contain the line')
	})

	it('fails when the verb does not match the status', () => {
		const dir = folder({
			'0001-first.md': adr('0001', 'first', 'Replaced by ADR 0002', []),
			'0002-second.md': adr('0002', 'second', 'Accepted', ['new rule']).replace(
				'## Decision',
				'Supersedes ADR 0001\n\n## Decision'
			),
		})
		const result = run(dir, '--check')
		expect(result.code).toBe(1)
		expect(result.out).toContain("must contain the line 'Replaces ADR 0001'")
	})
})

describe('scripts/adr.sh --check retired decisions', () => {
	it('allows a superseded ADR to describe its historical decision in prose', () => {
		const historical = adr('0001', 'first', 'Superseded by ADR 0002', []).replace(
			'## Decision\n\n',
			'## Decision\n\nThe original storage approach simplified deployment.\n'
		)
		const dir = folder({
			'0001-first.md': historical,
			'0002-second.md': adr('0002', 'second', 'Accepted', ['new rule']).replace(
				'## Decision',
				'Supersedes ADR 0001\n\n## Decision'
			),
		})
		const result = run(dir, '--check')
		expect(result.code).toBe(0)
		expect(readFileSync(join(dir, 'adr/0001-first.md'), 'utf8')).toBe(historical)
	})

	it('preserves a replaced ADR with its original decision and rationale', () => {
		const historical = adr('0001', 'first', 'Replaced by ADR 0002', [
			'Use the original cache because it fits the deployment constraints.',
		])
		const dir = folder({
			'0001-first.md': historical,
			'0002-second.md': adr('0002', 'second', 'Accepted', ['new rule']).replace(
				'## Decision',
				'Replaces ADR 0001\n\n## Decision'
			),
		})
		const result = run(dir, '--check')
		expect(result.code).toBe(0)
		expect(readFileSync(join(dir, 'adr/0001-first.md'), 'utf8')).toBe(historical)
	})

	it('fails on a chain to another retired ADR', () => {
		const dir = folder({
			'0001-first.md': adr('0001', 'first', 'Superseded by ADR 0002', ['still stands']),
			'0002-second.md': adr('0002', 'second', 'Superseded by ADR 0003', ['still stands']),
			'0003-third.md': adr('0003', 'third', 'Accepted', ['new rule']),
		})
		const result = run(dir, '--check')
		expect(result.code).toBe(1)
		expect(result.out).toContain('which is not accepted')
	})
})

describe('scripts/adr.sh --check identifiers and statuses', () => {
	it('accepts stable identifiers with gaps and counts records rather than the last identifier', () => {
		const dir = folder({
			'0002-second.md': adr('0002', 'second', 'Superseded by ADR 0007', ['original decision']),
			'0007-seventh.md': adr('0007', 'seventh', 'Accepted', ['current decision']).replace(
				'## Decision',
				'Supersedes ADR 0002\n\n## Decision'
			),
		})
		const result = run(dir, '--check')
		expect(result.code).toBe(0)
		expect(result.out).toBe('adr: 2 decisions, identifiers, statuses and links consistent\n')
		expect(run(dir, '').out).toBe('0007  seventh\n')
	})

	it('rejects duplicate identifiers even when their filenames differ', () => {
		const dir = folder({
			'0001-first.md': accepted,
			'0001-second.md': adr('0001', 'second', 'Accepted', ['different decision']),
		})
		const result = run(dir, '--check')
		expect(result.code).toBe(1)
		expect(result.out).toContain('duplicate ADR number 0001')
	})

	it('continues to reject identifier zero', () => {
		const dir = folder({ '0000-zero.md': adr('0000', 'zero', 'Accepted', ['rule']) })
		const result = run(dir, '--check')
		expect(result.code).toBe(1)
		expect(result.out).toContain('ADR number must be positive')
	})

	it('fails on an unknown status', () => {
		const dir = folder({ '0001-first.md': adr('0001', 'first', 'Maybe', ['rule']) })
		const result = run(dir, '--check')
		expect(result.code).toBe(1)
		expect(result.out).toContain('status must be')
	})
})
