import fs from 'node:fs'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'

for(const dir of ['src','public/js','scripts','tests']){
  for(const path of fs.readdirSync(dir,{recursive:true})){
    if(path.endsWith('.js'))execFileSync(process.execPath,['--check',dir+'/'+path])
  }
}
const read=p=>fs.readFileSync(p,'utf8')
const manifest=JSON.parse(read('package.json'))
const lock=JSON.parse(read('package-lock.json'))
assert.deepEqual(manifest.dependencies,lock.packages[''].dependencies)
assert.ok(read('src/server.js').includes('export default deployment'))
assert.ok(read('public/demo.html').includes('Practice only'))
for(const file of ['views/admin.html','views/landing.html','views/staff.html','views/scanner.html','views/install.html','views/card.html','public/google-wallet.svg','node_modules/html5-qrcode/html5-qrcode.min.js'])assert.ok(fs.statSync(file).size)
for(const item of JSON.parse(read('vercel.json')).crons)assert.ok(read('src/server.js').includes(item.path))
for(const item of ['.env','data','node_modules'])assert.ok(read('.vercelignore').split(/\r?\n/).includes(item))
console.log('Syntax, dependency lock, static assets, deployment entry, ignore list and cron paths checked.')
