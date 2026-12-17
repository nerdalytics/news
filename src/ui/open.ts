import { safeUrl } from '../format.ts'

function isIosHomeScreenApp(): boolean {
	return (navigator as Navigator & { standalone?: boolean }).standalone === true
}

export function openInBrowser(value: string): void {
	const url = safeUrl(value)
	if (!url) return
	if (isIosHomeScreenApp()) location.assign(`x-safari-${url}`)
	else window.open(url, '_blank', 'noopener')
}
