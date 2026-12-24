import { HOSTED_MAX_AGE_MS } from './src/availability.ts'
const request = globalThis.fetch
const now = Date.now()
Date.now = () => now + HOSTED_MAX_AGE_MS
globalThis.fetch = async (input, init) => {
 const path = new URL(input).pathname
 if (path.endsWith('/issues') && !init.method && !new URL(input).searchParams.has('labels')) {
   console.log('Simulating a stale issue list')
   return Response.json([])
 }
 if (path.endsWith('/issues') && init.method === 'POST' && (!init.body.includes('(durableffbb3)') || process.env.RETRY)) throw Error('Unexpected issue creation')
 const response = await request(input,init)
 if (path.endsWith('/actions/workflows')) {
   const data=await response.json()
   return Response.json({workflows:data.workflows.filter(w=>w.id===467447833)})
 }
 return response
}
