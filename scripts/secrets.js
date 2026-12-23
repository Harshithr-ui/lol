import {randomBytes} from 'node:crypto'
import fs from 'node:fs'

// Generate once per deployment environment. Never echo credentials to build logs.
const path='data/vercel.env'
if(process.env.VERCEL)throw Error('Run this command locally only.')
fs.mkdirSync('data',{recursive:true})
if(fs.existsSync(path)){
  console.log('Kept the existing private file at '+path)
}else{
  const keys=['QR_SIGNING_SECRET','ADMIN_KEY','CRON_SECRET']
  const values=keys.map(name=>name+'='+randomBytes(32).toString('hex')).join('\n')
  fs.writeFileSync(path,values+'\nSTAMP_COOLDOWN_MINUTES=60\nAPPLE_WALLET_ENABLED=false\n',{flag:'wx',mode:0o600})
  console.log('Generated a private '+path+'. Add a pooled DATABASE_URL and PUBLIC_URL in Vercel.')
}
