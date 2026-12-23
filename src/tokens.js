import {createHmac,randomBytes,timingSafeEqual} from 'node:crypto'
import {signing} from './config.js'

export const newId=()=>randomBytes(16).toString('hex')
export const digest=(value,key=signing)=>createHmac('sha256',key).update(value).digest('base64url')
export function equal(a,b) {
  const x=Buffer.from(a), y=Buffer.from(b)
  return x.length===y.length && timingSafeEqual(x,y)
}
export function sign(id,key=signing) {
  return Buffer.from(id).toString('base64url')+'.'+digest(id,key)
}
// Compare the complete canonical form so alternate base64 spellings also fail.
export function verify(token,key=signing) {
  if(typeof token!=='string'||!/^[-_\w]{43}\.[-_\w]{43}$/.test(token)) return null
  const id=Buffer.from(token.split('.')[0],'base64url').toString()
  return /^[0-9a-f]{32}$/.test(id)&&equal(token,sign(id,key))?id:null
}
