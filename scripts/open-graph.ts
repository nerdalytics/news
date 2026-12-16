import type { HtmlTagDescriptor } from 'vite'
import en from '../src/i18n/en.json' with { type: 'json' }

export function pageRoute(path: string) {
	if (path === '/app/index.html' || path === '/app/') return 'app/'
	if (path === '/welcome/index.html' || path === '/welcome/') return 'welcome/'
	return ''
}

export function openGraph(path: string, repository: string): HtmlTagDescriptor[] {
	const [owner, project] = repository.split('/')
	const base = `https://${owner}.github.io/${project}/`
	const route = pageRoute(path)
	const reader = route === 'app/'
	const properties = {
		'og:type': 'website',
		'og:site_name': 'TheNews',
		'og:url': base + route,
		'og:title': reader ? en.welcome.openApp : en.welcome.title,
		'og:description': reader ? en.share.readerDescription : en.welcome.intro,
		'og:locale': 'en_US',
		'og:image': `${base}share/${reader ? 'reader' : 'welcome'}.png`,
		'og:image:type': 'image/png',
		'og:image:width': '1200',
		'og:image:height': '630',
		'og:image:alt': reader ? en.share.readerImage : en.share.welcomeImage,
	}
	return Object.entries(properties).map(([property, content]) => ({
		tag: 'meta',
		attrs: { property, content },
		injectTo: 'head',
	}))
}
