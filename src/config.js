import fs from 'node:fs'
import {randomBytes} from 'node:crypto'

const env=process.env
export const serverless=env.VERCEL==='1'
if(!serverless&&fs.existsSync('.env'))process.loadEnvFile('.env')
export const production=serverless||env.NODE_ENV==='production'
export const port=Number(env.PORT||3000)
export const database=env.DATABASE_URL||env.POSTGRES_URL||undefined
// A zero-configuration deployment is a static rehearsal. No customer records are written.
export const demoOnly=serverless&&(!database||env.DEMO_ONLY==='true')
const platformHost=env.VERCEL_ENV==='preview'?env.VERCEL_URL:env.VERCEL_PROJECT_PRODUCTION_URL||env.VERCEL_URL
export const base=(env.PUBLIC_URL||(platformHost?'https://'+platformHost:'http://localhost:'+port)).replace(/\/$/,'')
export const cooldown=Number(env.STAMP_COOLDOWN_MINUTES||60)
if(!Number.isInteger(cooldown)||cooldown<0||cooldown>10080)throw Error('Invalid stamp cooldown')
if(production&&!demoOnly&&(!database||!base.startsWith('https://')||new URL(base).origin!==base))
  throw Error('Set DATABASE_URL and a public HTTPS origin')
if(!production)fs.mkdirSync('data',{recursive:true})

function secret(name){
  if(env[name]&&Buffer.byteLength(env[name])>=32)return env[name]
  if(demoOnly)return randomBytes(32).toString('hex')
  if(production||env[name])throw Error('Set '+name+' to at least 32 random bytes')
  const file='data/'+name
  if(!fs.existsSync(file))fs.writeFileSync(file,randomBytes(32).toString('hex'),{mode:0o600})
  return fs.readFileSync(file,'utf8').trim()
}
export const signing=secret('QR_SIGNING_SECRET')
export const adminKey=secret('ADMIN_KEY')
export const cronKey=env.CRON_SECRET||''
if(adminKey===signing||cronKey&&(cronKey.length<32||[adminKey,signing].includes(cronKey)))throw Error('Use independent 32-byte secrets')
export const secure=base.startsWith('https:')
export const cookie={httpOnly:true,sameSite:'strict',secure,path:'/'}
