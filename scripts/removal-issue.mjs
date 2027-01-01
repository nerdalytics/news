import { globSync, readFileSync } from 'node:fs'

function location(pattern, text, fallback, alternative = text) {
	const paths = globSync(pattern).filter((file) => {
		const content = readFileSync(file, 'utf8')
		return content.includes(text) || content.includes(alternative)
	})
	return (paths.length ? paths.sort() : [fallback]).map((path) => `\`${path}\``).join(', ')
}

export function issueBody({ id, name, workflow, failures, days }) {
	const first = failures.at(-1)
	const latest = failures.at(0)
	return [
		`${name} (\`${id}\`) has failed ${failures.length} times in a row since ${first.created_at}.`,
		'',
		`- Workflow: [${workflow.name}](${workflow.html_url})`,
		`- First failure: ${first.html_url}`,
		`- Latest failure: ${latest.html_url}`,
		`- The reader hides a hosted source whose feed is older than ${days} days, as in src/availability.ts.`,
		'',
		'Remove the source by deleting:',
		'',
		`- \`.github/workflows/source-${id}.yml\``,
		`- \`scripts/hosted/sources/${id}.mjs\``,
		`- the \`${id}\` entry in ${location('src/sources/**/*.ts', `id: '${id}'`, 'src/sources/')}`,
		`- \`taglines.${id}\` in \`src/i18n/*.json\``,
		`- the \`${id}\` probe in ${location('test/**/hosted-*.test.ts', `'${id}'`, 'test/hosted-*.test.ts', `/sources/${id}.mjs`)}`,
		'',
		`The \`data-${id}\` branch keeps the last feed and can be deleted separately.`,
	].join('\n')
}
