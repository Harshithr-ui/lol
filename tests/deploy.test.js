import test from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {sharedStore} from '../src/limits.js'
import {openDB} from '../src/db.js'

// Separate processes keep platform variables out of local test suites.
const run=(extra,code)=>execFileSync(process.execPath,['--input-type=module','-e',code],{
  env:{...process.env,VERCEL:'1',VERCEL_ENV:'preview',VERCEL_URL:'test.example.org',DEMO_ONLY:'false',
    PUBLIC_URL:'',POSTGRES_URL:'',DATABASE_URL:'',GOOGLE_ISSUER_ID:'',GOOGLE_SERVICE_ACCOUNT_JSON:'',
    QR_SIGNING_SECRET:'',ADMIN_KEY:'',CRON_SECRET:'',...extra},encoding:'utf8',timeout:30000
})
test('Vercel default export enters demo mode without secrets or database',()=>{
  run({},`
    import app from './src/server.js'
    import {once} from 'node:events'
    import assert from 'node:assert/strict'
    const server=app.listen(0,'127.0.0.1')
    await once(server,'listening')
    const get=p=>fetch('http://127.0.0.1:'+server.address().port+p,{redirect:'manual'})
    assert.equal((await get('/')).headers.get('location'),'/demo.html')
    assert.equal((await (await get('/health')).json()).mode,'demo')
    assert.equal((await get('/staff')).status,503)
    server.close()
  `)
})
test('live environment runs with polling and a protected, awaited cron endpoint',()=>{
  const secret=()=>randomBytes(32).toString('hex')
  run({QR_SIGNING_SECRET:secret(),ADMIN_KEY:secret(),CRON_SECRET:secret(),DATABASE_URL:'postgres://invalid.invalid/test'},`
    import {build} from './src/server.js'
    import {openDB} from './src/db.js'
    import {once} from 'node:events'
    import {base,cronKey,demoOnly} from './src/config.js'
    import assert from 'node:assert/strict'
    assert.equal(base,'https://test.example.org')
    assert.equal(demoOnly,false)
    // An injected ephemeral fixture exercises production routing without a hosted DB.
    const db=await openDB('',true)
    const app=await build(db)
    const server=app.listen(0,'127.0.0.1')
    await once(server,'listening')
    const get=(p,headers={})=>fetch('http://127.0.0.1:'+server.address().port+p,{headers,redirect:'manual'})
    const cron='/api/cron/wallet'
    assert.equal((await get(cron)).status,401)
    assert.equal((await get(cron,{authorization:'Bearer '+cronKey})).status,200)
    const link=(await get('/s/noor-cafe?web=1')).headers.get('location')
    assert.equal((await (await get('/api/card/'+link.slice(3))).json()).poll,true)
    assert.equal((await get(link+'/events')).status,204)
    server.close()
    db.close()
  `)
})
test('separate server instances share a rate bucket without persisting raw keys',async t=>{
  const db=await openDB('',false)
  t.after(()=>db.close())
  const get=()=>{
    const {store}=sharedStore({...db,pg:true},'access')
    store.init({windowMs:60000})
    return store
  }
  const a=get(),b=get()
  assert.equal((await a.increment('client')).totalHits,1)
  assert.equal((await b.increment('client')).totalHits,2)
  await b.decrement('client')
  assert.equal((await a.increment('client')).totalHits,2)
  assert.notEqual((await db.one('SELECT bucket FROM rate_buckets')).bucket,'client')
  await db.all('UPDATE rate_buckets SET expires=0')
  assert.equal((await b.increment('client')).totalHits,1)
  await a.resetKey('client')
  assert.equal((await db.all('SELECT * FROM rate_buckets')).length,0)
})
