import http from 'node:http'
import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {build} from '../src/server.js'
import {openDB} from '../src/db.js'
import {adminKey} from '../src/config.js'
import {wallet} from '../src/wallet.js'

async function setup(t){
  const db=await openDB('',true)
  const app=await build(db,wallet(db,{issuer:'',json:''}))
  const server=app.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(async()=>{server.closeAllConnections();server.close();await db.close()})
  const base='http://127.0.0.1:'+server.address().port
  const get=(path,cookie='')=>fetch(base+path,{headers:{cookie}})
  const post=(path,body,cookie='',key='')=>fetch(base+'/api/'+path,{method:'POST',
    headers:{'Content-Type':'application/json',cookie,'X-Admin-Key':key},body:JSON.stringify(body)})
  const login=pin=>post('login',{shop:'noor-cafe',pin})
  return {get,post,db,login}
}
const cookie=r=>r.headers.get('set-cookie').split(';')[0]
test('cookie reuse, authenticated stamp, SSE update, cooldown and refusal audit', {timeout:15000},async t=>{
  const {get,post,db,login}=await setup(t)
  const first=await get('/s/noor-cafe')
  const c=cookie(first)
  await get('/s/noor-cafe',c)
  assert.equal((await db.all('SELECT id FROM cards')).length,1)
  const {token}=await (await get('/api/landing/noor-cafe',c)).json()
  assert.equal((await get('/c/'+token+'/qr.png')).headers.get('content-type'),'image/png')
  assert.equal((await post('stamp',{token})).status,401)
  const auth=await login('4321')
  assert.match(auth.headers.get('set-cookie'),/HttpOnly.*SameSite=Strict/)
  const staff=cookie(auth)
  const events=await get('/c/'+token+'/events')
  const reader=events.body.pipeThrough(new TextDecoderStream()).getReader()
  assert.match((await reader.read()).value,/"stamps":0/)
  assert.equal((await post('stamp',{token},staff)).status,200)
  assert.match((await reader.read()).value,/"stamps":1/)
  await reader.cancel()
  assert.equal((await post('stamp',{token},staff)).status,409)
  assert.equal((await post('stamp',{token:'bad'},staff)).status,409)
  assert.equal((await db.all("SELECT * FROM stamp_log WHERE action='refused'")).length,2)
})
test('the sixth PIN attempt is blocked after five failures',async t=>{
  const {login}=await setup(t)
  for(let i=0;i<5;i++)assert.equal((await login('0000')).status,401)
  assert.equal((await login('4321')).status,429)
})
test('owner authentication, creation, editing and isolation',async t=>{
  const {post,get,login}=await setup(t)
  const data={original:null,id:'pink',theme:'rose',name:'Pink Rose',goal:9,accent_word:'Rose',
    lat:null,lng:null,pin:'1234',logo:null,reward_text:'One tea',cooldown_minutes:15}
  assert.equal((await post('admin',data)).status,401)
  assert.equal((await post('admin',data,'',adminKey)).status,200)
  assert.equal((await post('admin',{...data,pin:'',original:'pink',goal:7},'',adminKey)).status,200)
  const c=cookie(await get('/s/pink'))
  const {token,goal}=await (await get('/api/landing/pink',c)).json()
  assert.equal(goal,7)
  const staff=cookie(await login('4321'))
  assert.equal((await (await post('stamp',{token},staff)).json()).error,'This card belongs to another shop')
})
test('Wallet PNG sizes and conditional cache',async t=>{
  const {get}=await setup(t)
  for(const [path,w,h] of [['/img/hero/noor-cafe/3.png?v=1-3-active',1032,336],['/img/logo/noor-cafe.png',660,660]]){
    const r=await get(path)
    const bytes=Buffer.from(await r.arrayBuffer())
    assert.equal(bytes.readUInt32BE(16),w)
    assert.equal(bytes.readUInt32BE(20),h)
    assert.ok(r.headers.get('etag'))
    const status=await new Promise((resolve,reject)=>{
      http.get(r.url,{headers:{'If-None-Match':r.headers.get('etag')}},response=>{
        response.resume()
        resolve(response.statusCode)
      }).on('error',reject)
    })
    assert.equal(status,304)
  }
})


test('operator issues isolated shop access, owner controls the permanent tag and staff permissions',async t=>{
  const {get,post,login,db}=await setup(t)
  const data={original:null,id:'mint-juice',name:'Mint Juice',accent_word:'Juice',goal:7,reward_text:'A free juice',
    lat:null,lng:null,pin:'849211',logo:null,theme:'mint',cooldown_minutes:30,entry_mode:'web'}
  assert.equal((await post('admin',data,'',adminKey)).status,200)
  const issue=async()=>await (await post('admin/owner-key',{id:'noor-cafe'},'',adminKey)).json()
  const {key}=await issue()
  assert.ok(key.length>=32)
  const root=await get('/health')
  const list=secret=>fetch(new URL('/api/admin',root.url),{headers:{'X-Admin-Key':secret}})
  const response=await (await list(key)).json()
  assert.equal(response.operator,false)
  assert.deepEqual(response.shops.map(s=>s.id),['noor-cafe'])
  assert.equal((await post('admin',{...data,original:data.id},'',key)).status,403)
  assert.equal((await post('admin/owner-key',{id:data.id},'',key)).status,403)
  const staff=cookie(await login('4321'))
  assert.equal((await post('staff/theme',{theme:'rose'},staff)).status,403)
  const draft={...data,id:'noor-cafe',name:'Noor Cafe',original:'noor-cafe',pin:'',staff_style:true}
  assert.equal((await post('admin',draft,'',key)).status,200)
  assert.equal((await post('staff/theme',{theme:'rose',goal:1},staff)).status,400)
  assert.equal((await post('staff/theme',{theme:'rose'},staff)).status,200)
  const join=new URL('/s/noor-cafe',root.url)
  const web=await fetch(join,{redirect:'manual'})
  assert.equal(web.status,302)
  const link=web.headers.get('location')
  const token=link.split('/').pop()
  assert.equal((await post('stamp',{token},staff)).status,200)
  assert.equal((await post('admin',{...draft,entry_mode:'choice',pin:'398094',theme:'aurora'},'',key)).status,200)
  const choice=await fetch(join,{headers:{cookie:cookie(web),'user-agent':'iPhone'},redirect:'manual'})
  assert.equal(choice.status,200)
  assert.equal((await db.all('SELECT id FROM cards')).length,1)
  const live=await (await get('/api/card/'+token)).json()
  assert.deepEqual([live.stamps,live.theme],[1,'aurora'])
  assert.equal((await post('staff/theme',{theme:'mint'},staff)).status,403)
  assert.equal((await get('/join/noor-cafe.png')).headers.get('content-type'),'image/png')
  assert.equal((await get('/join/nobody.png')).status,404)
  await issue()
  assert.equal((await list(key)).status,401)
})

test('staff shortcut is shop-scoped, PIN guarded, reusable for one shift and locked after sign-out',async t=>{
  const {get,login,db,post}=await setup(t)
  const path='/staff/noor-cafe/'
  const page=await get(path+'scan')
  assert.equal(new URL(page.url).pathname,path+'pin')
  const html=await page.text()
  assert.match(html,/Noor Cafe/)
  assert.ok(!html.includes('/scanner.js')&&!html.includes('4321'))
  const manifest=await (await get(path+'manifest.webmanifest')).json()
  assert.equal(manifest.display,'standalone')
  assert.equal(manifest.start_url,path+'scan')
  assert.equal(manifest.scope,path)
  assert.equal((await get('/staff-setup/noor-cafe.png')).headers.get('content-type'),'image/png')
  for(const icon of manifest.icons){
    const bytes=Buffer.from(await (await get(icon.src)).arrayBuffer())
    assert.equal(bytes.readUInt32BE(16),parseInt(icon.sizes))
  }
  const unlock=await login('4321')
  const staff=cookie(unlock)
  assert.equal((await unlock.json()).scanner,manifest.start_url)
  assert.match(unlock.headers.get('set-cookie'),/Max-Age=43200/)
  const reopened=await get(path+'pin',staff)
  assert.equal(new URL(reopened.url).pathname,manifest.start_url)
  assert.match(await reopened.text(),/id="camera"/)
  assert.equal((await get('/staff/unknown/scan',staff)).status,404)
  await db.all("INSERT INTO shops(id,name,reward_text,pin_hash) SELECT 'another','Another',reward_text,pin_hash FROM shops")
  assert.equal(new URL((await get('/staff/another/scan',staff)).url).pathname,'/staff/another/pin')
  const logout=await post('logout',{},staff)
  assert.match(logout.headers.get('set-cookie'),/staff=;/)
  assert.equal(new URL((await get(path+'scan')).url).pathname,path+'pin')
})
