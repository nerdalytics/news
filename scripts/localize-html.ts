import en from '../src/i18n/en.json' with { type: 'json' }
import { pageCopy } from '../src/welcome/copy.ts'

function escapeHtml(text: string): string {
	return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;')
}

export function localizeHtml(html: string): string {
	return html
		.replace('{{about}}', () => escapeHtml(en.common.about))
		.replace('{{requiresJS}}', () => escapeHtml(en.common.requiresJS))
		.replace('{{description}}', () => escapeHtml(en.common.description))
		.replace(
			/aria-label="{{([\w.]+)}}"/g,
			(_, key: string) => `data-label="${key}" aria-label="${escapeHtml(pageCopy(en, key))}"`
		)
		.replace(/>{{([\w.]+)}}</g, (_, key: string) => {
			const text = pageCopy(en, key)
			const fallback = text.includes('{n}') ? '' : escapeHtml(text.replaceAll('*', ''))
			return ` data-copy="${key}">${fallback}<`
		})
}
