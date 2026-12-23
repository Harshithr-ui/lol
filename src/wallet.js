import google from 'google-auth-library'
import jwt from 'jsonwebtoken'
import {base,serverless} from './config.js'
import {themes,number} from '../public/js/theme.js'
import {digest,sign,newId} from './tokens.js'
import {seedFor} from './images.js'

const api='https://walletobjects.googleapis.com/walletobjects/v1/'
const sleep=ms=>new Promise(done=>setTimeout(done,ms))
export function wallet(db,{issuer=process.env.GOOGLE_ISSUER_ID,json=process.env.GOOGLE_SERVICE_ACCOUNT_JSON,
  request,wait=sleep,origin=base}={}) {
  const enabled=!!(issuer&&json)
  if(Boolean(issuer)!==Boolean(json)) throw Error('Both Google settings are required')
  let key
  if(enabled){
    try {
      key=JSON.parse(json)
      if(!origin.startsWith('https://')||!key.client_email||!key.private_key||!/^\d+$/.test(issuer)) throw Error()
    } catch { throw Error('Check Wallet configuration and HTTPS origin') }
    const auth=new google.GoogleAuth({credentials:key,scopes:['https://www.googleapis.com/auth/wallet_object.issuer']})
    request??=async options=>(await auth.getClient()).request({...options,timeout:serverless?5000:10000,retry:false})
  }
  const image=(uri,value)=>({sourceUri:{uri},contentDescription:{defaultValue:{language:'en-US',value}}})
  function loyaltyClass(s) {
    return {id:issuer+'.'+s.id,issuerName:s.name,programName:s.name+' Loyalty',
      programLogo:image(origin+'/img/logo/'+s.id+'.png?r='+s.revision,s.name),
      hexBackgroundColor:themes[s.theme][0],countryCode:'IN',reviewStatus:'UNDER_REVIEW'}
  }
  function object(s,c) {
    const token=sign(c.id)
    const url=origin+'/img/hero/'+s.id+'/'+c.stamps+'.png?v='+[c.card_number,c.stamps,c.state].join('-')+'&s='+seedFor(c.id)+'&r='+s.revision
    return {id:issuer+'.'+digest('object:'+c.id).replaceAll('-','_'),classId:issuer+'.'+s.id,state:'ACTIVE',
      loyaltyPoints:{label:'Stamps',balance:{int:c.stamps}},
      secondaryLoyaltyPoints:{label:'Card',balance:{string:number(c.card_number)}},
      barcode:{type:'QR_CODE',value:token,alternateText:c.id.slice(-6)},
      heroImage:image(url,c.stamps+' of '+s.goal+' stamps'),
      textModulesData:[{id:'reward',header:'Reward',body:s.reward_text+' · '+s.goal+' stamps'},
        {id:'completed',header:'Cards completed',body:String(c.completed_count)}],
      linksModuleData:{uris:[{id:'live',uri:origin+'/c/'+token,description:'Open live card'}]},
      merchantLocations:s.lat==null?[]:[{latitude:s.lat,longitude:s.lng}]}
  }
  function save(s,c) {
    if(!enabled)return null
    const token=jwt.sign({iss:key.client_email,aud:'google',typ:'savetowallet',origins:[new URL(origin).hostname],
      payload:{loyaltyObjects:[object(s,c)]}},key.private_key,{algorithm:'RS256'})
    return 'https://pay.google.com/gp/v/save/'+token
  }
  // Persist intent inside the purchase transaction. Newer versions win during retries.
  async function queue(q,job) {
    if(!enabled)return
    await q.all(`INSERT INTO wallet_jobs (job,version,due) VALUES (?,?,?)
      ON CONFLICT(job) DO UPDATE SET version=excluded.version,due=excluded.due,attempts=0`,[job,newId(),Date.now()])
  }
  async function sync(job) {
    const [kind,id]=job.split(':')
    if(kind==='shop'){
      const data=loyaltyClass(await db.one('SELECT * FROM shops WHERE id=?',[id]))
      try {await request({method:'POST',url:api+'loyaltyClass',data})}
      catch(e){
        if(e.response?.status!==409) throw e
        const {id:classId,...changes}=data
        await request({method:'PATCH',url:api+'loyaltyClass/'+classId,data:changes})
      }
      return
    }
    const c=await db.one('SELECT * FROM cards WHERE id=?',[id])
    const s=await db.one('SELECT * FROM shops WHERE id=?',[c.shop_id])
    const {id:objectId,classId,state,barcode,linksModuleData,...changes}=object(s,c)
    const retries=serverless?0:3
    for(let i=0;i<=retries;i++){
      try {await request({method:'PATCH',url:api+'loyaltyObject/'+objectId,data:changes});return}
      catch(e){
        // A pass may not have been saved yet. The next save always signs current data.
        if(e.response?.status===404)return
        if(i===retries) throw e
        await wait(250*2**i)
      }
    }
  }
  let busy=false
  async function flush() {
    if(!enabled||busy)return
    busy=true
    try {
      const jobs=await db.all('SELECT * FROM wallet_jobs WHERE due<=? ORDER BY due LIMIT ?',[Date.now(),serverless?3:12])
      for(const {job,version,attempts} of jobs){
        // Claim a lease. Another instance may already have processed this revision.
        const claimed=await db.one('UPDATE wallet_jobs SET due=? WHERE job=? AND version=? AND due<=? RETURNING version',
          [Date.now()+90000,job,version,Date.now()])
        if(!claimed)continue
        try {
          await sync(job)
          await db.all('DELETE FROM wallet_jobs WHERE job=? AND version=?',[job,version])
        } catch {
          await db.all('UPDATE wallet_jobs SET due=?,attempts=attempts+1 WHERE job=? AND version=?',
            [Date.now()+Math.min(3600000,5000*2**attempts),job,version])
        }
      }
    } finally {busy=false}
  }
  return {enabled,save,queue,flush,object,loyaltyClass}
}
