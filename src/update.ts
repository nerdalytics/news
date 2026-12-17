import { responseBytes } from './feed-input.mjs'
import { projectRoot } from './project.ts'
import { MINUTE } from './time.ts'
import { isRecord, parseJson } from './validation.ts'

const MAX_VERSION_BYTES = 1024
const BUILD_ID = /^(?:[0-9a-f]{12}|local-\d{13})$/
const CHECK_INTERVAL_MS = 10 * MINUTE
const RELOADED_FOR_KEY = 'thenews:reloaded-for'

let lastCheck = 0

async function latestBuild(): Promise<string | undefined> {
	try {
		const response = await fetch(new URL('version.json', projectRoot()), { cache: 'no-store' })
		if (!response.ok) return undefined
		const bytes = await responseBytes(response, MAX_VERSION_BYTES)
		const input = parseJson(new TextDecoder().decode(bytes))
		if (!isRecord(input)) return undefined
		const { build } = input
		return typeof build === 'string' && BUILD_ID.test(build) ? build : undefined
	} catch {
		return undefined
	}
}

function alreadyTried(build: string): boolean {
	try {
		if (sessionStorage.getItem(RELOADED_FOR_KEY) === build) return true
		sessionStorage.setItem(RELOADED_FOR_KEY, build)
		return false
	} catch {
		return true
	}
}

async function check(reload: () => void): Promise<void> {
	if (document.visibilityState !== 'visible') return
	if (performance.now() - lastCheck < CHECK_INTERVAL_MS && lastCheck > 0) return
	lastCheck = performance.now()
	const build = await latestBuild()
	if (!build || build === __BUILD_ID__ || alreadyTried(build)) return
	reload()
}

export function watchForUpdates(reload: () => void = () => location.reload()): void {
	document.addEventListener('visibilitychange', () => void check(reload))
	addEventListener('pageshow', (event) => {
		if (event.persisted) void check(reload)
	})
}
