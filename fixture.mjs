import { HOSTED_MAX_AGE_MS } from './src/availability.ts'
const send = globalThis.fetch
const now = Date.now()
if (process.env.SIMULATE_AGE) Date.now = () => now + HOSTED_MAX_AGE_MS
const ids = ['recover48589','orphan48589']
globalThis.fetch = async (input, init) => {
 const url = new URL(input.replace('/git/trees/main?', '/git/trees/'+process.env.GITHUB_SHA+'?'))
 if(url.searchParams.has('branch'))url.searchParams.set('branch',process.env.GITHUB_REF_NAME)
 const path = url.pathname
 if(init.method) {
   const allowed = ids.some(id=>path.endsWith('/labels/hosted-audit-'+id) || (path.endsWith('/labels') && JSON.parse(init.body).name==='hosted-audit-'+id) || (path.endsWith('/issues') && JSON.parse(init.body).title.endsWith('('+id+')')))
   const target = path.match(/\/issues\/(\d+)(?:\/comments)?$/)?.[1]
   if(!allowed && !(target && process.env.TEST_ISSUES?.split(',').includes(target))) throw Error('Blocked unsafe write '+path)
 }
 if (process.env.INTERRUPT && path.endsWith('/issues/108') && init.method==='PATCH') return new Response(null,{status:503})
 const response = await send(url,init)
 if(!response.ok || init.method)return response
 if(path.endsWith('/labels'))return Response.json((await response.json()).filter(l=>ids.some(id=>l.name==='hosted-audit-'+id)))
 if(path.includes('/git/trees/')) {
   const data=await response.json()
   return Response.json({...data,tree:data.tree.filter(x=>!x.path.startsWith('.github/workflows/source-') || ids.some(id=>x.path.endsWith('/source-'+id+'.yml')))})
 }
 return response
}
