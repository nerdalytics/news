import { resolve4 } from 'node:dns/promises'
import { get } from 'node:https'
import { BlockList, isIP } from 'node:net'
import { text } from 'node:stream/consumers'
import { webUrl } from '../../src/feed-input.mjs'

const blocked = new BlockList()
for (const range of [
	'0.0.0.0/8',
	'10.0.0.0/8',
	'100.64.0.0/10',
	'127.0.0.0/8',
	'169.254.0.0/16',
	'172.16.0.0/12',
	'192.0.0.0/24',
	'192.0.2.0/24',
	'192.31.196.0/24',
	'192.52.193.0/24',
	'192.88.99.0/24',
	'192.168.0.0/16',
	'192.175.48.0/24',
	'198.18.0.0/15',
	'198.51.100.0/24',
	'203.0.113.0/24',
	'224.0.0.0/3',
	'168.63.129.16/32',
]) {
	const [address, prefix] = range.split('/')
	blocked.addSubnet(address, Number(prefix))
}

export function endpoint(value, base) {
	const url = URL.parse(value, base)
	if (
		!url ||
		!webUrl(url.href) ||
		url.protocol !== 'https:' ||
		url.port ||
		isIP(url.hostname) ||
		!url.hostname.includes('.') ||
		url.href.length > 1024
	)
		return
	url.hash = ''
	return url.href
}

export function publicAddress(address) {
	return isIP(address) === 4 && !blocked.check(address)
}

const origin = 'https://nerdalytics.github.io'
const maxBytes = 2 * 1024 * 1024

function request(hostname, address, path) {
	return new Promise((resolve, reject) => {
		get(
			{
				hostname: address,
				servername: hostname,
				path,
				agent: false,
				signal: AbortSignal.timeout(8000),
				headers: {
					Host: hostname,
					Origin: origin,
					'User-Agent': 'TheNews/1.0 (+https://github.com/nerdalytics/news)',
				},
			},
			(response) => {
				let size = 0
				response.on('data', (chunk) => {
					size += chunk.length
					if (size > maxBytes) response.destroy(new Error('Response too large'))
				})
				text(response).then(
					(body) => resolve({ body, status: response.statusCode, headers: response.headers }),
					reject
				)
			}
		).on('error', reject)
	})
}

export async function inspectUrl(value, lookup = resolve4, read = request, hop = 0) {
	const href = endpoint(value)

	if (href && hop <= 3) {
		const { hostname, pathname, search } = new URL(href)
		const addresses = await lookup(hostname)
		if (!addresses.length || !addresses.every(publicAddress)) throw new Error('Blocked address')
		const { body, headers, status } = await read(hostname, addresses[0], pathname + search)
		const cors = ['*', origin].includes(headers['access-control-allow-origin'])
		if (![301, 302, 303, 307, 308].includes(status))
			return { href, body, status, cors, type: headers['content-type'] ?? '' }
		if (headers.location) {
			const next = await inspectUrl(endpoint(headers.location, href), lookup, read, hop + 1)
			return { ...next, cors: cors && next.cors }
		}
	}
	throw new Error('Unusable destination')
}
