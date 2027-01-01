import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { stdout } from 'node:process'
import { isDeepStrictEqual } from 'node:util'
import semver from 'semver'

function npm(...args) {
	const result = spawnSync('npm', [...args, '--ignore-scripts', '--json'], {
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'inherit'],
		maxBuffer: 16 * 1024 * 1024,
	})
	if (result.error) throw result.error
	const data = JSON.parse(result.stdout)
	if (
		data.error ||
		(result.status !== 0 &&
			!(args[0] === 'audit' && result.status === 1 && data.metadata?.vulnerabilities?.total > 0))
	) {
		throw new Error(`npm ${args[0]} failed`)
	}
	return data
}

function audit() {
	const report = npm('audit')
	if (
		report.auditReportVersion !== 2 ||
		!report.vulnerabilities ||
		!Number.isInteger(report.metadata?.vulnerabilities?.total)
	) {
		throw new Error('Invalid npm audit report')
	}
	return report.vulnerabilities
}

export function patchedVersion(current, range, versions) {
	if (!semver.validRange(range) || !semver.satisfies(current, range))
		throw new Error('Unexpected advisory range')
	const patched = versions.filter(
		(version) =>
			semver.valid(version) === version &&
			!semver.prerelease(version) &&
			semver.gt(version, current) &&
			!semver.satisfies(version, range)
	)
	if (!patched.length) throw new Error('No stable upgrade available')
	const major = Math.min(...patched.map((version) => semver.major(version)))
	return semver.maxSatisfying(patched, `${major}.x`)
}

const registryName = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/

function packageName(name) {
	if (!registryName.test(name) || Object.hasOwn(Object.prototype, name)) {
		throw new Error('Unsupported npm package name')
	}
	return name
}

export function parents(node, tools) {
	const path = []
	let item = node
	while (tools[item.name] !== item.version) {
		const [edge, extra] = item.dependents
		if (extra || edge?.type !== 'prod' || !semver.valid(edge.from.version)) {
			throw new Error(`Review dependency path for ${node.name}`)
		}
		item = edge.from
		path.unshift(`${packageName(item.name)}@${item.version}`)
	}
	if (!path.length) throw new Error('Use Dependabot for direct dependencies')
	return path
}

export function prune(rules, installed) {
	for (const [selector, children] of Object.entries(rules)) {
		const version = selector.slice(selector.lastIndexOf('@') + 1)
		if (typeof children !== 'object' || !selector.includes('@') || !semver.valid(version)) continue
		prune(children, installed)
		if (!installed.has(selector) || !Object.keys(children).length) delete rules[selector]
	}
}

function resolveDependency(name, issue, packages) {
	const [location] = issue.nodes
	if (
		issue.isDirect ||
		issue.nodes.length !== 1 ||
		!packages[location]?.dev ||
		!location.endsWith(`node_modules/${packageName(name)}`)
	) {
		throw new Error(`Manual review required for ${name}`)
	}
	const [node, extra] = npm('explain', location)
	if (
		extra ||
		node.name !== name ||
		node.location !== location ||
		node.version !== packages[location].version
	)
		throw new Error('Unexpected npm tree')
	return node
}

function plan(manifest, packages) {
	const rules = manifest.overrides ?? {}
	const installed = new Set(
		Object.entries(packages).map(
			([location, entry]) => `${location.split('node_modules/').at(-1)}@${entry.version}`
		)
	)
	prune(rules, installed)
	const changes = new Map()
	for (const [name, issue] of Object.entries(audit())) {
		if (!issue.via.some((entry) => typeof entry === 'object')) continue
		const node = resolveDependency(name, issue, packages)
		const { location } = node
		const path = parents(node, manifest.devDependencies)
		let scope = rules
		for (const key of path) {
			scope[key] ??= {}
			scope = scope[key]
		}
		if (Object.hasOwn(scope, name) && scope[name] !== node.version)
			throw new Error(`Conflicting override for ${name}`)
		const version = patchedVersion(node.version, issue.range, npm('view', name, 'versions'))
		scope[name] = version
		changes.set(location, version)
		stdout.write(`${path.join(' > ')} > ${name} ${node.version} → ${version}\n`)
	}
	if (Object.keys(rules).length) manifest.overrides = rules
	else Reflect.deleteProperty(manifest, 'overrides')
	return changes
}

function verifyDownloads(before, after, changes) {
	for (const [location, next] of Object.entries(after)) {
		if (Object.hasOwn(before, location) && !changes.has(location)) continue
		if (
			!next.dev ||
			!next.integrity?.startsWith('sha512-') ||
			!next.resolved?.startsWith('https://registry.npmjs.org/')
		)
			throw new Error(`Unverified package at ${location}`)
	}
}

export function verifyLock(before, after, changes) {
	for (const [location, previous] of Object.entries(before)) {
		const next = after[location]
		if (!next || semver.lt(next.version, previous.version))
			throw new Error(`Removal or downgrade of ${location}`)
		if (
			changes.has(location)
				? next.version !== changes.get(location)
				: !isDeepStrictEqual(next, previous)
		) {
			throw new Error(`Unexpected lockfile change for ${location}`)
		}
	}
	verifyDownloads(before, after, changes)
}

function update() {
	const original = readFileSync('package.json', 'utf8')
	const lock = readFileSync('package-lock.json', 'utf8')
	const manifest = JSON.parse(original)
	const { packages } = JSON.parse(lock)
	const changes = plan(manifest, packages)
	if (isDeepStrictEqual(manifest, JSON.parse(original))) {
		stdout.write('No override changes needed.\n')
		return
	}
	try {
		writeFileSync('package.json', `${JSON.stringify(manifest, null, '\t')}\n`)
		const flags = ['--strict-peer-deps', '--no-fund', '--no-audit']
		npm('install', '--package-lock-only', ...flags)
		verifyLock(packages, JSON.parse(readFileSync('package-lock.json', 'utf8')).packages, changes)
		npm('ci', ...flags)
		npm('ls', '--all')
		if (Object.keys(audit()).length) throw new Error('Unresolved npm advisories')
	} catch (error) {
		writeFileSync('package.json', original)
		writeFileSync('package-lock.json', lock)
		throw error
	}
}

if (import.meta.main) update()
