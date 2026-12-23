import {generateKeyPairSync} from 'node:crypto'
import test from 'node:test'
import assert from 'node:assert/strict'
import jwt from 'jsonwebtoken'
import {openDB} from '../src/db.js'
import {wallet} from '../src/wallet.js'
import {newId,verify} from '../src/tokens.js'
test('Wallet JWT, class creation, durable failed PATCH and recovery',async()=>{
  const db=await openDB('',true)
  const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048})
  let failed=true
  const calls=[]
  const w=wallet(db,{issuer:'123',origin:'https://example.org',json:JSON.stringify({
    client_email:'test@example.org',private_key:privateKey.export({type:'pkcs8',format:'pem'})}),
    wait:async()=>{},request:async o=>{calls.push(o.method);if(failed&&o.method==='PATCH')throw Error()}})
  const id=newId()
  await db.all("INSERT INTO cards(id,shop_id) VALUES (?,'noor-cafe')",[id])
  const s=await db.one('SELECT * FROM shops'),c=await db.one('SELECT * FROM cards')
  const token=w.save(s,c).split('/').pop()
  const obj=jwt.verify(token,publicKey,{algorithms:['RS256']}).payload.loyaltyObjects[0]
  assert.equal(verify(obj.barcode.value),id)
  assert.match(obj.heroImage.sourceUri.uri,/v=1-0-active/)
  await w.queue(db,'shop:'+s.id)
  await w.flush()
  await w.queue(db,'card:'+id)
  await w.flush()
  assert.deepEqual(calls,['POST','PATCH','PATCH','PATCH','PATCH'])
  assert.equal((await db.one('SELECT * FROM wallet_jobs')).attempts,1)
  failed=false
  await db.all('UPDATE wallet_jobs SET due=0')
  await w.flush()
  assert.equal((await db.all('SELECT * FROM wallet_jobs')).length,0)
  await db.close()
})
