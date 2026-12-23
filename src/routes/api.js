import {changed} from '../apns.js'
import z from 'zod'
import jwt from 'jsonwebtoken'
import {EventEmitter} from 'node:events'
import {signing,serverless} from '../config.js'
import {verify,digest,equal} from '../tokens.js'
import {snapshot} from './customer.js'

export const updates=new EventEmitter()
updates.setMaxListeners(0)
export async function session(req,db) {
  let auth
  try { auth=jwt.verify(req.cookies.staff,signing,{algorithms:['HS256'],audience:'staff'}) }
  catch {return null}
  const shop=await db.one('SELECT * FROM shops WHERE id=?',[auth.shop])
  return shop&&equal(auth.pin,digest(shop.pin_hash))?shop:null
}
export function transition(card,shop,action,now=Date.now()) {
  if(!card)return {error:'Code not recognised'}
  if(card.shop_id!==shop.id)return {error:'This card belongs to another shop'}
  const full=card.state==='reward_ready'
  if(action==='redeem'){
    if(!full)return {error:'Reward not ready'}
    return {stamps:0,card_number:card.card_number+1,completed_count:card.completed_count+1,
      state:'active',last_stamp_at:card.last_stamp_at}
  }
  if(full)return {error:'Card is full. Redeem it first',ready:true}
  const minutes=shop.cooldown_minutes
  const elapsed=now-new Date(card.last_stamp_at).getTime()
  if(card.last_stamp_at&&elapsed<minutes*60000){
    return {error:minutes===60?'Stamped less than an hour ago':'Try again in '+Math.ceil(minutes-elapsed/60000)+' min'}
  }
  const stamps=card.stamps+1
  return {stamps,card_number:card.card_number,completed_count:card.completed_count,
    state:stamps>=shop.goal?'reward_ready':'active',last_stamp_at:new Date(now).toISOString()}
}

// Read and lock before applying the rules so simultaneous scans cannot race.
export async function apply(db,w,shop,id,action,apple) {
  return db.tx(async q=>{
    const card=id?await q.one('SELECT * FROM cards WHERE id=?'+(db.pg?' FOR UPDATE':''),[id]):null
    const next=transition(card,shop,action)
    await q.all('INSERT INTO stamp_log(card_id,shop_id,action,reason,at) VALUES(?,?,?,?,?)',
      [card?.id??null,shop.id,next.error?'refused':action,next.error||null,new Date().toISOString()])
    const summary={goal:shop.goal,reward:shop.reward_text}
    if(next.error)return next.ready?{...summary,stamps:card.stamps,...next}:next
    await q.all('UPDATE cards SET stamps=?,card_number=?,completed_count=?,state=?,last_stamp_at=? WHERE id=?',
      [next.stamps,next.card_number,next.completed_count,next.state,next.last_stamp_at,id])
    await changed(q,card,apple)
    await w.queue(q,'card:'+id)
    return {...summary,stamps:next.stamps,ready:next.state==='reward_ready'}
  })
}
export function api(app,db,w,apple){
  for(const action of ['stamp','redeem'])app.post('/api/'+action,async(req,res)=>{
    const shop=await session(req,db)
    if(!shop)return res.status(401).json({error:'Sign in again'})
    const input=z.object({token:z.string().max(200)}).strict().safeParse(req.body)
    const id=input.success?verify(input.data.token):null
    const result=await apply(db,w,shop,id,action,apple)
    if(!result.error){
      updates.emit(id)
      if(serverless&&(apple.enabled||w.enabled))result.sync=true
    }
    res.status(result.error?409:200).json(result)
  })
  app.get('/c/:token/events',async(req,res)=>{
    if(serverless)return res.status(204).end()
    const token=req.params.token,id=verify(token)
    if(!id||!await snapshot(db,token))return res.sendStatus(404)
    res.set({'Content-Type':'text/event-stream','Cache-Control':'no-cache, no-transform','X-Accel-Buffering':'no'})
    res.flushHeaders()
    let last=''
    async function send(){
      try {
        const row=JSON.stringify(await snapshot(db,token))
        if(row!==last){res.write('data: '+row+'\n\n');last=row}
        else res.write(': heartbeat\n\n')
      } catch {res.end()}
    }
    updates.on(id,send)
    const timer=setInterval(send,15000)
    res.on('close',()=>{clearInterval(timer);updates.off(id,send)})
    await send()
  })
}
