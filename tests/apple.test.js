import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {openDB} from '../src/db.js'
import {build} from '../src/server.js'
import {wallet} from '../src/wallet.js'
import {appleSettings,entry} from '../src/apple.js'

async function setup(t,settings) {
  const db=await openDB('',true)
  const w=wallet(db,{issuer:'',json:''})
  const app=await build(db,w,settings)
  const server=app.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(async()=>{server.closeAllConnections();server.close();await db.close()})
  const request=(path,options={})=>fetch('http://127.0.0.1:'+server.address().port+path,{redirect:'manual',...options})
  return {db,request,w}
}
test('iOS entry respects cookies, feature flag, web, manual, bots and Android',async t=>{
  assert.equal(appleSettings({}).enabled,false)
  assert.equal(entry('iPhone',{},true,false),'web')
  assert.equal(entry('Macintosh',{},true,true),'ipad-pass')
  const {db,request}=await setup(t,{enabled:true})
  const visit=(cookie='',query='',ua='iPhone Safari')=>request('/s/noor-cafe'+query,{headers:{'user-agent':ua,cookie}})
  const first=await visit()
  assert.equal(first.status,302)
  const token=first.headers.get('location').match(/^\/pass\/(.*)\.pkpass$/)[1]
  const cookie=first.headers.get('set-cookie').split(';')[0]
  assert.equal((await visit(cookie)).headers.get('location'),'/c/'+token)
  assert.equal((await visit(cookie,'?manual=1')).status,200)
  assert.equal((await visit(cookie,'','WhatsApp iPhone')).status,200)
  assert.equal((await visit(cookie,'','Android')).status,200)
  assert.equal((await db.all('SELECT id FROM cards')).length,1)
  assert.match((await visit('','?web=1')).headers.get('location'),/^\/c\//)
})

import {authorized,passAuth,passJSON} from '../src/apple.js'
import {newId,verify} from '../src/tokens.js'
const options={enabled:true,origin:'https://example.org',team:'TESTTEAM01',type:'pass.org.example.test'}
const shop={id:'noor-cafe',name:'Noor Cafe',theme:'chai',reward_text:'Free bun maska',goal:8,
  address:'Example Street',lat:12.9,lng:77.6,cooldown_minutes:60}
const card={id:newId(),stamps:3,card_number:2,completed_count:1,state:'active'}
test('unsigned store card has the signed QR, location and scoped credentials',()=>{
  const p=passJSON(shop,card,options)
  assert.equal(verify(p.barcodes[0].message),card.id)
  assert.equal(p.storeCard.primaryFields[0].value,'3 / 8')
  assert.equal(p.storeCard.primaryFields[0].changeMessage,"Stamp added. You're at %@")
  assert.equal(p.locations[0].latitude,shop.lat)
  assert.equal(p.storeCard.auxiliaryFields[0].value,'Nº 02')
  assert.equal(p.authenticationToken,passAuth(card.id))
  const header='ApplePass '+p.authenticationToken
  assert.ok(authorized(header,card.id))
  assert.ok(!authorized(header,newId()))
  assert.ok(!authorized('ApplePass '+p.barcodes[0].message,card.id))
  const full=passJSON(shop,{...card,stamps:8,state:'reward_ready'},options)
  assert.equal(full.storeCard.auxiliaryFields[1].value,'Reward unlocked: Free bun maska')
})

import {appleArtwork,appleSizes,touchIcon} from '../src/images.js'
test('all Wallet PNGs and Home Screen icons use the intended scale',async()=>{
  for(const theme of ['chai','mint','rose','aurora']){
    const s={...shop,theme}
    const art=await appleArtwork(s,card)
    assert.equal(Object.keys(art).length,9)
    for(const [name,[width,height]] of Object.entries(appleSizes)){
      for(const scale of [1,2,3]){
        const img=art[name+(scale===1?'':'@'+scale+'x')+'.png']
        assert.equal(img.readUInt32BE(16),width*scale)
        assert.equal(img.readUInt32BE(20),height*scale)
      }
    }
    const icon=await touchIcon(s)
    assert.equal(icon.readUInt32BE(16),180)
    assert.equal(icon.readUInt32BE(20),180)
  }
})

import {certificates} from './certificates.js'
import {unzipSync} from 'fflate'
import {createHash} from 'node:crypto'
import {sign} from '../src/tokens.js'
test('download validates QR and returns a signed, complete archive or the same web card',async t=>{
  const settings=certificates(options)
  const {db,request}=await setup(t,settings)
  await db.all('INSERT INTO cards (id,shop_id) VALUES (?,?)',[card.id,shop.id])
  const path='/pass/'+sign(card.id)+'.pkpass'
  assert.equal((await request('/pass/forged.pkpass')).status,404)
  const response=await request(path)
  assert.equal(response.headers.get('content-type'),'application/vnd.apple.pkpass')
  const archive=unzipSync(new Uint8Array(await response.arrayBuffer()))
  const manifest=JSON.parse(Buffer.from(archive['manifest.json']))
  assert.equal(Object.keys(manifest).length,10)
  for(const [file,hash] of Object.entries(manifest)){
    assert.equal(createHash('sha1').update(archive[file]).digest('hex'),hash)
  }
  assert.ok(archive.signature.length>500)
  await db.all('UPDATE cards SET updated_at=updated_at+1000 WHERE id=?',[card.id])
  settings.key='invalid'
  assert.equal((await request(path)).headers.get('location'),'/c/'+sign(card.id)+'?wallet=unavailable')
})

const devicePath='/passkit/v1/devices/deviceABC/registrations/'+options.type
const auth=id=>({authorization:'ApplePass '+passAuth(id)})
const register=(request,id,token='ab'.repeat(32))=>request(devicePath+'/'+id,{
  method:'POST',headers:{...auth(id),'content-type':'application/json'},body:JSON.stringify({pushToken:token})
})
test('registration, deltas, 304, scoped access, deletion and re-adding',async t=>{
  const {db,request}=await setup(t,certificates(options))
  const id=card.id,other=newId()
  for(const serial of [id,other])await db.all('INSERT INTO cards(id,shop_id,updated_at) VALUES(?,?,?)',[serial,shop.id,Date.now()])
  const path='/passkit/v1/passes/'+options.type+'/'+id
  assert.equal((await request(path,{headers:auth(other)})).status,401)
  assert.equal((await register(request,id)).status,201)
  assert.equal((await register(request,id,'ff'.repeat(32))).status,200)
  const result=await (await request(devicePath)).json()
  assert.deepEqual(result.serialNumbers,[id])
  const url=devicePath+'?passesUpdatedSince='+result.lastUpdated
  assert.equal((await request(url)).status,204)
  const pass=await request(path,{headers:auth(id)})
  assert.equal(pass.status,200)
  const headers={...auth(id),'If-Modified-Since':pass.headers.get('last-modified')}
  assert.equal((await request(path,{headers})).status,304)
  assert.equal((await register(request,other)).status,201)
  assert.deepEqual((await (await request(url)).json()).serialNumbers,[other])
  for(const serial of [id,other]){
    assert.equal((await request(devicePath+'/'+serial,{method:'DELETE',headers:auth(serial)})).status,200)
    assert.equal((await db.all('SELECT * FROM apple_devices')).length,serial===id?1:0)
  }
  assert.equal((await request(devicePath)).status,204)
  assert.equal((await register(request,id)).status,201)
  assert.equal((await request('/passkit/v1/log',{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({logs:['test download']})})).status,200)
})

import {pushWorker} from '../src/apns.js'
import {apply} from '../src/routes/api.js'
test('committed stamp survives APNs failure, retries, redeem and invalid device cleanup',async t=>{
  const settings=certificates(options)
  const {db,request,w}=await setup(t,settings)
  await db.all('INSERT INTO cards(id,shop_id,updated_at,stamps) VALUES(?,?,?,7)',[card.id,shop.id,Date.now()])
  await register(request,card.id)
  const before=await (await request(devicePath)).json()
  const action=name=>apply(db,w,shop,card.id,name,settings)
  const pushResults=[{status:503},{status:200},{status:410}]
  const flush=pushWorker(db,settings,async()=>pushResults.shift())
  await flush()
  assert.equal(pushResults.length,3)
  assert.equal((await action('stamp')).ready,true)
  const delta=await (await request(devicePath+'?passesUpdatedSince='+before.lastUpdated)).json()
  assert.deepEqual(delta.serialNumbers,[card.id])
  await flush()
  assert.equal((await db.one('SELECT stamps FROM cards')).stamps,8)
  assert.equal((await db.one('SELECT attempts FROM apple_jobs')).attempts,1)
  await db.all('UPDATE apple_jobs SET due=0')
  await flush()
  assert.equal((await action('stamp')).ready,true)
  await flush()
  assert.equal(pushResults.length,1)
  await action('redeem')
  await flush()
  assert.equal((await db.all('SELECT * FROM apple_devices')).length,0)
  assert.equal((await db.all('SELECT * FROM apple_registrations')).length,0)
  assert.equal((await db.all('SELECT * FROM apple_jobs')).length,0)
  const final=await db.one('SELECT * FROM cards')
  assert.deepEqual([final.id,final.stamps,final.card_number],[card.id,0,2])
  assert.equal((await register(request,card.id)).status,201)
  const r=await request('/passkit/v1/passes/'+settings.type+'/'+card.id,{headers:auth(card.id)})
  const p=JSON.parse(Buffer.from(unzipSync(new Uint8Array(await r.arrayBuffer()))['pass.json']))
  assert.equal(p.serialNumber,card.id)
  assert.equal(p.storeCard.primaryFields[0].value,'0 / 8')
  assert.equal(p.storeCard.auxiliaryFields[0].value,'Nº 02')
})

test('disabled Wallet keeps the signed card in the standalone manifest and Home Screen icon',async t=>{
  const {request}=await setup(t,{enabled:false})
  const first=await request('/s/noor-cafe',{headers:{'user-agent':'iPhone Safari'}})
  const url=first.headers.get('location')
  assert.match(url,/^\/c\//)
  const html=await (await request(url)).text()
  assert.ok(html.includes('viewport-fit=cover')&&html.includes('apple-touch-icon'))
  const manifest=await (await request(url+'/manifest.webmanifest')).json()
  assert.equal(manifest.start_url,url)
  assert.equal(manifest.display,'standalone')
  const touch=await request('/img/touch/noor-cafe/180.png')
  assert.equal(Buffer.from(await touch.arrayBuffer()).readUInt32BE(16),180)
  assert.equal((await request('/c/invalid/manifest.webmanifest')).status,404)
})
test('same-second changes advance the HTTP validator and stale auth is rejected',async t=>{
  const settings=certificates(options)
  const {db,request,w}=await setup(t,settings)
  const id=newId()
  await db.all('INSERT INTO cards(id,shop_id,updated_at) VALUES(?,?,?)',[id,shop.id,Date.now()])
  const before=await db.one('SELECT updated_at FROM cards')
  await apply(db,w,shop,id,'stamp',settings)
  const after=await db.one('SELECT updated_at FROM cards')
  assert.ok(after.updated_at>=before.updated_at+1000)
  const url='/passkit/v1/passes/'+options.type+'/'+id
  assert.equal((await request(url,{headers:{...auth(id),'If-Modified-Since':new Date(before.updated_at).toUTCString()}})).status,200)
  assert.equal((await request(devicePath+'/'+id,{method:'DELETE',headers:auth(newId())})).status,401)
})
