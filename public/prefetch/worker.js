const shell = new URL('./', self.location.href)
const files = ['./', 'lab.js', 'lab.css', 'sample.json'].map((path) => new URL(path, shell).href)
const cacheName = 'thenews:prefetch-lab:v1'
const requests = files.map((url) => new Request(url, { cache: 'reload' }))
self.addEventListener('install', (event) => {
	event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(requests)))
})
self.addEventListener('fetch', (event) => {
	if (event.request.method !== 'GET' || !files.includes(event.request.url)) return
	event.respondWith(
		fetch(event.request, { cache: 'no-cache' }).catch(async () => {
			const cache = await caches.open(cacheName)
			return (await cache.match(event.request)) ?? Response.error()
		})
	)
})
