import { existsSync, readFileSync } from 'node:fs'
import { exit, stderr, stdout } from 'node:process'

const path = 'reports/mutation/mutation.json'
if (!existsSync(path)) {
	stderr.write('Run npm run test:mutation first.\n')
	exit(1)
}
const report = JSON.parse(readFileSync(path, 'utf8'))
const missed = new Map()
const survivors = new Map()
const killed = new Set()

function record(group, key, site) {
	if (!group.has(key)) group.set(key, new Set())
	group.get(key).add(site)
}

for (const [file, source] of Object.entries(report.files)) {
	for (const mutant of source.mutants) {
		const line = mutant.location.start.line
		if (mutant.status === 'NoCoverage') record(missed, file, line)
		if (mutant.status === 'Survived') {
			for (const id of mutant.coveredBy ?? []) record(survivors, id, `${file}:${line}`)
		}
		for (const id of mutant.killedBy ?? []) killed.add(id)
	}
}

stdout.write('Tests that reached surviving mutations with no kills attributed in this run\n')
if (!report.config.disableBail)
	stdout.write(
		'Stryker stopped at the first failure. Recheck with --disableBail before judging a test.\n'
	)
for (const [file, suite] of Object.entries(report.testFiles)) {
	const candidates = suite.tests.filter((test) => survivors.has(test.id) && !killed.has(test.id))
	const groups = Map.groupBy(candidates, (test) => test.location?.start.line ?? test.name)
	for (const [line, tests] of groups) {
		const label = tests.length === 1 ? tests[0].name : `${tests.length} parameterized cases`
		const sites = new Set(tests.flatMap((test) => [...survivors.get(test.id)]))
		stdout.write(`${file}:${line} ${label}\n  ${[...sites].join(', ')}\n`)
	}
}

stdout.write('Lines with uncovered mutations\n')
for (const [file, lines] of missed)
	stdout.write(`${file}  ${[...lines].sort((a, b) => a - b).join(', ')}\n`)
