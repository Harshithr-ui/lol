import {verify} from '../tokens.js'
import {currentPass} from '../apns.js'
import {passRow} from '../apple.js'

function send(res,bytes,row){
  res.set('Last-Modified',new Date(Number(row.updated_at)).toUTCString())
  res.set({'Content-Type':'application/vnd.apple.pkpass','Content-Disposition':'attachment; filename="loyalty.pkpass"',
    'Cache-Control':'private, no-store'}).send(bytes)
}
export function passDownload(app,db,apple) {
  app.get('/pass/:token.pkpass',async(req,res)=>{
    const {token}=req.params
    const id=verify(token)
    if(!id)return res.sendStatus(404)
    const row=await passRow(db,id)
    if(!row)return res.sendStatus(404)
    if(apple.enabled){
      try {return send(res,await currentPass(row,apple),row)}
      catch {console.warn('Pass creation failed. Check signer settings and artwork.')}
    }
    res.redirect('/c/'+token+'?wallet=unavailable')
  })
}

import z from 'zod'
import {authorized} from '../apple.js'
import {nextTag} from '../db.js'

const registration='/passkit/v1/devices/:deviceId/registrations/:passTypeId'
const deviceKey=/^[A-Za-z0-9._-]{1,256}$/
const push=z.object({pushToken:z.string().regex(/^[a-fA-F0-9]{2,512}$/)})
const logBody=z.object({logs:z.array(z.string().max(4096)).max(100)})
export function passService(app,db,apple){
  app.use('/passkit',(req,res,next)=>apple.enabled?next():res.sendStatus(404))
  function valid(req,res,next){
    const {passTypeId,serial,deviceId}=req.params
    if(passTypeId!==apple.type||deviceId&&!deviceKey.test(deviceId)||serial&&!/^[a-f0-9]{32}$/.test(serial))
      return res.sendStatus(404)
    if(serial&&!authorized(req.get('Authorization'),serial)){
      console.warn('PassKit authentication refused')
      return res.sendStatus(401)
    }
    next()
  }
  app.post(registration+'/:serial',valid,async(req,res)=>{
    const {deviceId,passTypeId,serial}=req.params
    const {pushToken}=push.parse(req.body)
    const status=await db.tx(async q=>{
      if(!await q.one('SELECT id FROM cards WHERE id=?',[serial]))return 404
      await q.all(`INSERT INTO apple_devices(device_id,push_token) VALUES(?,?)
        ON CONFLICT(device_id) DO UPDATE SET push_token=excluded.push_token`,[deviceId,pushToken])
      const args=[deviceId,passTypeId,serial]
      if(await q.one('SELECT serial FROM apple_registrations WHERE device_id=? AND pass_type_id=? AND serial=?',args))return 200
      await q.all('INSERT INTO apple_registrations(device_id,pass_type_id,serial,registered_at) VALUES(?,?,?,?)',
        [...args,await nextTag(q)])
      return 201
    })
    res.status(status).end()
  })
  app.delete(registration+'/:serial',valid,async(req,res)=>{
    const {deviceId,passTypeId,serial}=req.params
    await db.tx(async q=>{
      if(db.pg)await q.one('SELECT device_id FROM apple_devices WHERE device_id=? FOR UPDATE',[deviceId])
      await q.all('DELETE FROM apple_registrations WHERE device_id=? AND pass_type_id=? AND serial=?',[deviceId,passTypeId,serial])
      await q.all('DELETE FROM apple_devices WHERE device_id=? AND NOT EXISTS (SELECT 1 FROM apple_registrations WHERE device_id=?)',[deviceId,deviceId])
    })
    res.status(200).end()
  })
  app.get(registration,valid,async(req,res)=>{
    const since=z.string().regex(/^\d{1,16}$/).default('0').parse(req.query.passesUpdatedSince)
    const {deviceId,passTypeId}=req.params
    const rows=await db.all(`SELECT r.serial,c.updated_at,r.registered_at FROM apple_registrations r
      JOIN cards c ON c.id=r.serial WHERE r.device_id=? AND r.pass_type_id=?
      AND (c.updated_at>? OR r.registered_at>?)`,[deviceId,passTypeId,Number(since),Number(since)])
    if(!rows.length)return res.status(204).end()
    const latest=rows.reduce((v,r)=>Math.max(v,Number(r.updated_at),Number(r.registered_at)),0)
    res.json({serialNumbers:rows.map(r=>r.serial),lastUpdated:String(latest)})
  })
  app.get('/passkit/v1/passes/:passTypeId/:serial',valid,async(req,res)=>{
    const row=await passRow(db,req.params.serial)
    if(!row)return res.sendStatus(404)
    const modified=new Date(Number(row.updated_at)).toUTCString()
    if(req.get('If-Modified-Since')===modified)return res.set('Last-Modified',modified).status(304).end()
    try{send(res,await currentPass(row,apple),row)}
    catch{console.warn('Wallet refresh failed');res.sendStatus(503)}
  })
  app.post('/passkit/v1/log',(req,res)=>{
    const {logs}=logBody.parse(req.body)
    // Client logs may contain complete authenticated URLs. Retain only diagnostic categories.
    for(const line of logs){
      const category=line.match(/signature|certificate|authentication|barcode|image|manifest|registration|download|update|connection|format|invalid|failed|error/gi)
      console.warn('PassKit device log:',category?.slice(0,8).join(' ').toLowerCase()||'other')
    }
    res.status(200).end()
  })
}

