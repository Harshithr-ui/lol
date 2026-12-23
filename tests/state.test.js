import test from 'node:test'
import assert from 'node:assert/strict'
import {transition,apply} from '../src/routes/api.js'
import {openDB} from '../src/db.js'
const shop={id:'noor-cafe',goal:8,cooldown_minutes:60}
const card={shop_id:shop.id,state:'active',stamps:0,completed_count:0,card_number:1}
test('cooldown boundary, full card, other shops, redemption',()=>{
  const first=transition(card,shop,'stamp',1000)
  const one={...card,...first}
  assert.equal(first.stamps,1)
  assert.ok(transition(one,shop,'stamp',3600999).error)
  assert.equal(transition(one,shop,'stamp',3601000).stamps,2)
  assert.ok(transition(one,{...shop,id:'other'},'stamp').error)
  assert.ok(transition(one,shop,'redeem').error)
  const full={...card,...transition({...card,stamps:7},shop,'stamp')}
  assert.equal(full.state,'reward_ready')
  assert.equal(transition(full,shop,'stamp').ready,true)
  const fresh=transition(full,shop,'redeem')
  assert.deepEqual([fresh.state,fresh.stamps,fresh.card_number,fresh.completed_count],['active',0,2,1])
})
test('concurrent scans result in one stamp and one refusal',async()=>{
  const db=await openDB('',true)
  await db.all("INSERT INTO cards(id,shop_id) VALUES('test','noor-cafe')")
  const scan=()=>apply(db,{queue:async()=>{}},shop,'test','stamp')
  const results=await Promise.all([scan(),scan()])
  assert.equal(results.filter(r=>r.error).length,1)
  assert.equal((await db.one('SELECT stamps FROM cards')).stamps,1)
  assert.equal((await db.all('SELECT * FROM stamp_log')).length,2)
  await db.close()
})
