export function projectRoot(): URL {
	const manifest = document.querySelector<HTMLLinkElement>('link[rel="manifest"]')
	return new URL('.', manifest?.href ?? document.baseURI)
}
