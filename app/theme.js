const themeCookie = /(?:^|;\s*)thenews_theme=(light|dark)(?:;|$)/
;(() => {
	window.__splashT0 = performance.now()
	try {
		const stored = themeCookie.exec(document.cookie)
		if (stored) document.documentElement.dataset.theme = stored[1]
	} catch {
		delete document.documentElement.dataset.theme
	}
})()
