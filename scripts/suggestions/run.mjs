import { readFileSync } from 'node:fs'
import { stdout } from 'node:process'
import { runnerImport } from 'vite'
import { assess } from './assess.mjs'

const { body } = JSON.parse(readFileSync(0, 'utf8'))
const {
	module: { SOURCES },
} = await runnerImport('./src/sources/index.ts', { configFile: false })
stdout.write(await assess(body ?? '', SOURCES))
