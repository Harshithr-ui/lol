import {passDownload,passService} from './routes/passkit.js'
import {appleSettings} from './apple.js'
import {pushWorker} from './apns.js'
import {admin} from './routes/admin.js'
import {staff} from './routes/staff.js'
import {api} from './routes/api.js'
import express from 'express'
import helmet from 'helmet'
import cookieParser from 'cookie-parser'
import {rateLimit as limiter} from 'express-rate-limit'
import {pathToFileURL} from 'node:url'
import {sharedStore} from './limits.js'
import {equal} from './tokens.js'
import {session} from './routes/api.js'
import {production,port,secure,serverless,demoOnly,cronKey} from './config.js'
import {openDB} from './db.js'
import {wallet} from './wallet.js'
import {images} from './images.js'
import {customer} from './routes/customer.js'

export async function build(db,w=wallet(db),apple=appleSettings()) {
  const app=express()
  app.disable('x-powered-by')
  if(!serverless)app.get('/demo.html',(_,res)=>res.sendFile('demo.html',{root:'public'}))
  if(production)app.set('trust proxy',1)
  app.use(helmet({referrerPolicy:{policy:'no-referrer'},contentSecurityPolicy:{directives:{
    defaultSrc:["'self'"],scriptSrc:["'self'"],styleSrc:["'self'","'unsafe-inline'",'https://fonts.googleapis.com'],
    fontSrc:["'self'",'https://fonts.gstatic.com'],imgSrc:["'self'",'data:','blob:'],
    mediaSrc:["'self'",'blob:'],workerSrc:["'self'",'blob:'],frameAncestors:["'none'"],
    upgradeInsecureRequests:secure?[]:null
  }}}))
  app.use(express.static('public',{index:false}))
  app.use(cookieParser())
  app.use('/api',limiter({skip:req=>req.method==='GET'&&req.path.startsWith('/card/'),...sharedStore(db,'api'),limit:180,windowMs:60000,message:{error:'Please wait a minute.'}}))
  app.use('/api/card',limiter({...sharedStore(db,'balance'),limit:1200,windowMs:60000}))
  app.use((req,res,next)=>{
    if(req.method==='POST'&&!req.is('application/json'))return res.sendStatus(415)
    res.set('Cache-Control','private, no-store')
    next()
  },express.json({limit:'2mb'}))
  app.get('/health',async(_,res)=>{
    await db.one('SELECT 1 AS ok')
    res.json({ok:true,mode:'live',database:db.pg?'postgres':'sqlite'})
  })
  const appleFlush=pushWorker(db,apple)
  // Short, awaited requests also work when the platform freezes the instance after a response.
  const drain=async()=>{
    await Promise.all([w.flush(),appleFlush()])
  }
  app.locals.drain=drain
  app.get('/api/cron/wallet',async(req,res)=>{
    if(!cronKey||!equal(req.get('authorization')||'','Bearer '+cronKey))return res.sendStatus(401)
    await db.all('DELETE FROM rate_buckets WHERE expires<=?',[Date.now()])
    await drain()
    res.json({ok:true})
  })
  app.post('/api/staff/sync',async(req,res)=>{
    if(!await session(req,db))return res.sendStatus(401)
    await drain()
    res.status(204).end()
  })
  app.get('/',async(_,res)=>{
    const first=await db.one("SELECT id FROM shops ORDER BY CASE WHEN id='noor-cafe' THEN 0 ELSE 1 END,created_at LIMIT 1")
    res.redirect(first?'/s/'+first.id:'/admin')
  })
  app.use(['/img','/join','/staff-setup'],limiter({...sharedStore(db,'image'),windowMs:60000,limit:180}))
  images(app,db,!production)
  app.use(['/pass','/passkit'],limiter({...sharedStore(db,'passkit'),limit:120,windowMs:60000}))
  passDownload(app,db,apple)
  passService(app,db,apple)
  customer(app,db,w,apple)
  api(app,db,w,apple)
  staff(app,db)
  admin(app,db,w,apple)
  app.use((err,req,res,next)=>{
    if(res.headersSent)return next(err)
    const invalid=err.name==='ZodError'||[400,413].includes(err.status)
    if(!invalid)console.error('Request failed',err.name)
    res.status(invalid?400:500).json({error:invalid?'Check the details and try again.':'Could not complete this request.'})
  })
  return app
}
// Vercel detects the default Express export. Cold starts share one initialization.
const deployment=express()
deployment.disable('x-powered-by')
let active
async function initialize(){
  const db=await openDB()
  try{return await build(db)}
  catch(error){await db.close();throw error}
}
deployment.use(async(req,res,next)=>{
  if(demoOnly){
    if(req.path==='/health')return res.json({ok:true,mode:'demo',persistent:false})
    if(req.path==='/'||req.path==='/demo')return res.redirect('/demo.html')
    if(req.path==='/api/cron/wallet')return res.status(204).end()
    return res.status(503).type('text').send('Demo only. Configure PostgreSQL and the deployment secrets to enable live cards.')
  }
  try{
    active??=initialize().catch(error=>{active=undefined;throw error})
    const handler=await active
    return handler(req,res,next)
  }catch{
    console.warn('Loyalty service initialization failed. Check database connectivity and environment settings.')
    res.status(503).json({error:'The card service is temporarily unavailable.'})
  }
})
export default deployment

if(!serverless&&process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const db=await openDB(), w=wallet(db)
  const apple=appleSettings()
  const app=await build(db,w,apple)
  if(apple.enabled){
    const flush=pushWorker(db,apple)
    setInterval(()=>flush().catch(()=>console.warn('Apple outbox unavailable')),750).unref()
  }
  if(w.enabled) {
    for(const s of await db.all('SELECT id FROM shops'))await w.queue(db,'shop:'+s.id)
    const sync=()=>w.flush().catch(()=>console.error('Wallet queue unavailable'))
    sync()
    setInterval(sync,1500).unref()
  }
  app.listen(port,production?'0.0.0.0':'127.0.0.1',()=>console.log('Loyalty server on port '+port))
}




