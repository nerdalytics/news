import { readFileSync, writeFileSync } from 'node:fs'
import { argv, exit, stderr, stdout } from 'node:process'
import { extract, files, isExempt } from './comments.mjs'

const BUDGET_FILE = 'comment-budget'

const offenders = []
let count = 0
for (const path of files()) {
	for (const c of extract(path)) {
		if (isExempt(path, c.text)) continue
		count++
		offenders.push(`${path}:${c.startLine}`)
	}
}

const budget = Number.parseInt(readFileSync(BUDGET_FILE, 'utf8').trim(), 10)

if (argv.includes('--write-budget')) {
	writeFileSync(BUDGET_FILE, `${count}\n`)
	stdout.write(`comment budget ratcheted to ${count}\n`)
} else if (count > budget) {
	stderr.write(`${count} comments exceed the budget of ${budget}.\n`)
	stderr.write(
		'Remove comments or record architectural decisions in adr/. Biome suppressions are allowed only under test/.\n'
	)
	for (const o of offenders) stderr.write(`  ${o}\n`)
	exit(1)
} else {
	stdout.write(`${count} comments within budget ${budget}\n`)
}
