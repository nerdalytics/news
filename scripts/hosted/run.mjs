import process from 'node:process'
import { writeFeed } from './lib.mjs'

const [source, output] = process.argv.slice(2)
if (!/^[a-z0-9]+$/.test(source ?? '') || !output) {
	process.stderr.write('Usage: node scripts/hosted/run.mjs <source> <output file>\n')
	process.exit(2)
}

try {
	const { default: fetchItems } = await import(`./sources/${source}.mjs`)
	const feed = await writeFeed(output, source, await fetchItems())
	process.stdout.write(`${source}: wrote ${feed.items.length} entries to ${output}\n`)
} catch (error) {
	process.stderr.write(`${source}: ${error.message}\n`)
	process.exit(1)
}
