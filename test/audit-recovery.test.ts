import { expect, it, vi } from 'vitest'
import {
	audit,
	auditLabel,
	github,
	old,
	pageSize,
	recent,
	success,
	workflow,
} from './audit-github.ts'

async function reported() {
	await audit([old])
	vi.resetModules()
}

it('links the recovery, closes as completed, removes the label and permits another incident', async () => {
	await reported()
	await audit([success, old])
	expect(github.comments).toHaveLength(1)
	expect(github.comments[0]?.body).toContain(success.html_url)
	expect(github.issueState).toBe('closed')
	expect(github.reason).toBe('completed')
	expect(github.labels.size).toBe(0)
	vi.resetModules()
	expect(await audit([old])).toHaveLength(1)
})

it('resumes after interrupted closure and deletion without duplicating comments', async () => {
	await reported()
	github.failClose = true
	await expect(audit([success])).rejects.toThrow('HTTP 503')
	expect(github.labels.size).toBe(1)
	vi.resetModules()
	github.failClose = false
	github.failDelete = true
	await expect(audit([success])).rejects.toThrow('HTTP 503')
	expect(github.issueState).toBe('closed')
	vi.resetModules()
	github.failDelete = false
	await audit([success])
	expect(github.comments).toHaveLength(1)
	expect(github.labels.size).toBe(0)
})

it('preserves a human issue even if a recorded label points at it', async () => {
	await reported()
	github.author = 'maintainer'
	await audit([success])
	expect(github.comments).toEqual([])
	expect(github.issueState).toBe('open')
	expect(github.labels.size).toBe(1)
})

it('ignores inconclusive runs and successes older than the issue', async () => {
	await reported()
	await audit([{ conclusion: 'cancelled' }, { conclusion: 'skipped' }, { conclusion: 'neutral' }])
	vi.resetModules()
	await audit([{ ...success, created_at: old.created_at }])
	expect(github.labels.size).toBe(1)
	expect(github.comments).toEqual([])
})

it('retires a removed source despite stale workflow history and keeps unrelated labels', async () => {
	await reported()
	github.labels.set('hosted-audit-manual', 'maintainer label')
	github.labels.set('bug', 'general')
	await audit([old], [], [], [workflow], [])
	expect(github.labels.has(auditLabel)).toBe(false)
	expect(github.labels.size).toBe(2)
	expect(github.posts).toBe(1)
	expect(github.comments[0]?.body).toContain('removed')
})

it('does not treat missing Actions results or an adapter without a workflow as removal', async () => {
	await reported()
	github.extraPaths = [workflow.path]
	await audit([], [], [], [])
	vi.resetModules()
	github.extraPaths = ['scripts/hosted/sources/example.mjs']
	await audit([], [], [], [])
	expect(github.labels.size).toBe(1)
	expect(github.comments).toEqual([])
})

it('removes an orphaned pending record even when no issue was created', async () => {
	github.labels.set(auditLabel, 'Hosted audit pending 952ed457-4bfc-41e9-82cc-de813357a8c9')
	await audit([], [], [], [])
	expect(github.labels.size).toBe(0)
	expect(github.comments).toEqual([])
})

it('does not retire any records when the repository tree is truncated', async () => {
	await reported()
	github.incomplete = true
	await expect(audit([], [], [], [])).rejects.toThrow('Incomplete source inventory')
	expect(github.labels.size).toBe(1)
	expect(github.comments).toEqual([])
})

it('looks past a full page of cancelled runs for a successful fetch', async () => {
	await reported()
	const cancelled = Array.from({ length: pageSize }, () => ({ conclusion: 'cancelled' }))
	await audit([...cancelled, success])
	expect(github.issueState).toBe('closed')
	expect(github.labels.size).toBe(0)
})

it('does not close a proposal after another failure follows an older success', async () => {
	await reported()
	await audit([recent, success])
	expect(github.issueState).toBe('open')
	expect(github.labels.size).toBe(1)
})
