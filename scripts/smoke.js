import assert from 'node:assert/strict'

const origin=new URL(process.argv[2]||'http://localhost:3000')
if(!['https:','http:'].includes(origin.protocol)||origin.username||origin.password)throw Error('Use a plain deployment URL')
async function fetchPath(path){
  const r=await fetch(new URL(path,origin),{redirect:'manual',signal:AbortSignal.timeout(20000)})
  assert.ok(r.ok,path+' returned HTTP '+r.status+' (check access restrictions and configuration)')
  return r
}
const health=await (await fetchPath('/health')).json()
assert.ok(health.ok)
assert.match(await (await fetchPath('/demo.html')).text(),/Practice only/)
if(health.mode==='live'){
  assert.match(await (await fetchPath('/admin')).text(),/Shop studio/)
  assert.match(await (await fetchPath('/staff')).text(),/Enter your PIN/)
  assert.match(await (await fetchPath('/scanner.js')).text(),/Html5Qrcode/)
  await fetchPath('/css/style.css')
  await fetchPath('/js/customer.js')
}
console.log('Smoke checks passed for '+health.mode+' mode. No shop or customer data was created.')
