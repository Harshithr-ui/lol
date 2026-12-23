import {connect} from 'node:http2'
import {nextTag} from './db.js'
import {passRow,signedPass} from './apple.js'

// The outbox and stamp commit together. A newer balance supersedes pending work.
export async function changed(q,card,settings) {
  const version=await nextTag(q,card.updated_at)
  await q.all('UPDATE cards SET updated_at=? WHERE id=?',[version,card.id])
  if(!settings?.enabled)return
  await q.all(`INSERT INTO apple_jobs(device_id,pass_type_id,serial,version,due)
    SELECT device_id,pass_type_id,serial,?,? FROM apple_registrations
    WHERE serial=? AND pass_type_id=?
    ON CONFLICT(device_id,pass_type_id,serial) DO UPDATE SET
    version=excluded.version,due=excluded.due,attempts=0`,[version,Date.now(),card.id,settings.type])
}

// Reuse an authenticated HTTP/2 connection during bursts. PassKit needs production APNs.
export function apns(settings){
  let client
  return async pushToken=>new Promise((resolve,reject)=>{
    if(!client||client.closed||client.destroyed){
      client=connect('https://api.push.apple.com',{
        cert:settings.cert+'\n'+settings.wwdr,key:settings.key,passphrase:settings.passphrase||undefined
      })
      const session=client
      session.on('error',()=>session.destroy())
      session.setTimeout(30000,()=>session.close())
    }
    const request=client.request({':method':'POST',':path':'/3/device/'+pushToken,
      'apns-topic':settings.type,'content-type':'application/json'})
    let status,body=''
    request.setEncoding('utf8')
    request.on('response',headers=>{status=headers[':status']})
    request.on('data',part=>body+=part)
    request.on('error',reject)
    request.setTimeout(10000,()=>{request.close();reject(Error('APNs timeout'))})
    request.on('end',()=>{
      let reason
      try{reason=JSON.parse(body).reason}catch{}
      resolve({status,reason})
    })
    request.on('close',()=>reject(Error('APNs stream closed')))
    request.end('{}')
  })
}

// Cache only a few recent signed revisions for the follow-up Wallet requests.
const cache=new WeakMap()
export async function currentPass(row,settings){
  let entries=cache.get(settings)
  if(!entries){entries=new Map();cache.set(settings,entries)}
  const key=row.id+':'+row.updated_at
  const hit=entries.get(key)
  if(hit&&hit.expires>Date.now())return hit.value
  const value=signedPass(row,settings)
  if(entries.size>=12)entries.delete(entries.keys().next().value)
  entries.set(key,{value,expires:Date.now()+30000})
  try{return await value}catch(e){entries.delete(key);throw e}
}
export function pushWorker(db,settings,send=apns(settings)){
  const where=' WHERE device_id=? AND pass_type_id=? AND serial=? AND version=?'
  let running=false
  async function deliver(job){
    const args=[job.device_id,job.pass_type_id,job.serial,job.version]
    try {
      const claim=await db.one('UPDATE apple_jobs SET due=?'+where+' AND due<=? RETURNING version',
        [Date.now()+60000,...args,Date.now()])
      if(!claim)return
      const row=await passRow(db,job.serial)
      if(!row||String(row.updated_at)!==String(job.version)){
        await db.all('DELETE FROM apple_jobs'+where,args)
        return
      }
      await currentPass(row,settings)
      const live=await db.one('SELECT device_id FROM apple_jobs'+where,args)
      if(!live)return
      const {status,reason}=await send(job.push_token)
      if(status===410||reason==='BadDeviceToken'||reason==='Unregistered'){
        // Don't remove a replacement token registered during this request.
        await db.all('DELETE FROM apple_devices WHERE device_id=? AND push_token=?',[job.device_id,job.push_token])
      }else if(status===200){
        await db.all('DELETE FROM apple_jobs'+where,args)
      }else throw Error('APNs rejected update')
    } catch {
      const delay=Math.min(3600000,1000*2**Math.min(12,job.attempts))
      await db.all('UPDATE apple_jobs SET attempts=attempts+1,due=?'+where,[Date.now()+delay,...args])
      console.warn('Apple Wallet update deferred')
    }
  }
  return async function flush(){
    if(!settings.enabled||running)return
    running=true
    try {
      const jobs=await db.all(`SELECT j.*,d.push_token FROM apple_jobs j JOIN apple_devices d
        ON d.device_id=j.device_id WHERE j.due<=? AND j.pass_type_id=? ORDER BY j.due LIMIT 8`,[Date.now(),settings.type])
      await Promise.all(jobs.map(deliver))
    }finally{running=false}
  }
}
