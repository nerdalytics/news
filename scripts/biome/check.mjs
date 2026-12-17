import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { argv, execPath } from 'node:process'

const biome = resolve(import.meta.dirname, '../../node_modules/@biomejs/biome/bin/biome')

export function checkBiome(...args) {
	const flags = [biome, ...args, '--error-on-warnings', '--max-diagnostics=none']
	const report = spawnSync(execPath, [...flags, '--reporter=sarif'], {
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'inherit'],
	})
	if (report.error) throw report.error
	if (report.status === 0) {
		const { runs } = JSON.parse(report.stdout)
		if (runs.length && runs.every((run) => run.results.length === 0)) return
	}

	spawnSync(execPath, flags, { stdio: 'inherit' })
	throw new Error('Biome must pass without errors, warnings or informational diagnostics.')
}

if (import.meta.main) checkBiome('check', ...argv.slice(2))
