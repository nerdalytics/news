import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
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
		return { code: 0, out: execFileSync('sh', [script, mode], { cwd: dir, encoding: 'utf8' }) }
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

describe('scripts/adr.sh --check', () => {
	it('passes a consistent folder', () => {
		const dir = folder({ '0001-first.md': accepted })
		expect(run(dir, '--check').code).toBe(0)
	})

	it('passes a superseded ADR that keeps a standing decision and is named back', () => {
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
		expect(run(dir, '--check').code).toBe(1)
	})

	it('fails when a superseded ADR has no decision left', () => {
		const dir = folder({
			'0001-first.md': adr('0001', 'first', 'Superseded by ADR 0002', []),
			'0002-second.md': adr('0002', 'second', 'Accepted', ['new rule']).replace(
				'## Decision',
				'Supersedes ADR 0001\n\n## Decision'
			),
		})
		const result = run(dir, '--check')
		expect(result.code).toBe(1)
		expect(result.out).toContain('must keep the decision bullets')
	})

	it('fails when a replaced ADR still has decisions', () => {
		const dir = folder({
			'0001-first.md': adr('0001', 'first', 'Replaced by ADR 0002', ['left over']),
			'0002-second.md': adr('0002', 'second', 'Accepted', ['new rule']).replace(
				'## Decision',
				'Replaces ADR 0001\n\n## Decision'
			),
		})
		const result = run(dir, '--check')
		expect(result.code).toBe(1)
		expect(result.out).toContain('remove its 1 decision bullets')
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

	it('fails on a numbering hole', () => {
		const dir = folder({ '0002-second.md': adr('0002', 'second', 'Accepted', ['rule']) })
		const result = run(dir, '--check')
		expect(result.code).toBe(1)
		expect(result.out).toContain('expected number 0001')
	})

	it('fails on an unknown status', () => {
		const dir = folder({ '0001-first.md': adr('0001', 'first', 'Maybe', ['rule']) })
		const result = run(dir, '--check')
		expect(result.code).toBe(1)
		expect(result.out).toContain('status must be')
	})
})
