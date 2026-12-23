import test from 'node:test'
import assert from 'node:assert/strict'
import {sign,verify,newId} from '../src/tokens.js'
test('128-bit random card IDs round-trip as signed, URL-safe tokens',()=>{
  const id=newId(), token=sign(id)
  assert.equal(id.length,32)
  assert.notEqual(id,newId())
  assert.equal(verify(token),id)
  assert.equal(token.includes(id),false)
})
test('reject forged, altered and malformed QR codes',()=>{
  const token=sign(newId())
  for(const bad of [undefined,{},'',token+'.',token+'=',token.slice(1),'A'+token.slice(1),token.slice(0,-2)+'!!',sign(newId(),'other')]) assert.equal(verify(bad),null)
})
