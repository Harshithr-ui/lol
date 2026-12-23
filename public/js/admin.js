import {draw,shine} from './card.js'
import {esc} from './theme.js'
const $=s=>document.querySelector(s)
const editor=$('#editor'),mount=$('#mount'),fields=editor.elements
let key='',current=null,settings,logo=null,timer
if(matchMedia('(prefers-color-scheme:dark)').matches)document.documentElement.dataset.mode='dark'
function say(t){
  $('#message').textContent=t
  clearTimeout(timer)
  timer=setTimeout(()=>$('#message').textContent='',5500)
}
async function request(body,path=''){
  const res=await fetch('/api/admin'+path,{method:body?'POST':'GET',headers:{'X-Admin-Key':key,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined})
  const data=await res.json()
  if(!res.ok)throw Error(data.error)
  return data
}
function read(){
  const d=Object.fromEntries(new FormData(editor))
  for(const name of ['goal','cooldown_minutes','lat','lng'])d[name]=d[name]===''?null:Number(d[name])
  return {...d,staff_style:$('#staff-style').checked,original:current?.id||null,logo:$('#remove').checked?'':logo}
}
function preview(){
  const d=read()
  const custom=!!(d.logo||(current?.has_logo&&d.logo===null))
  draw(mount,{...d,slug:current?.id,has_logo:custom&&!d.logo,revision:current?.revision,
    goal:Math.min(12,Math.max(6,Math.round(d.goal||8))),name:d.name||'Your Cafe',reward_text:d.reward_text||'Your reward',
    seed:'preview',card_number:1,stamps:3},!!mount.querySelector('.flipped'))
  if(d.logo){
    const img=mount.querySelector('img')
    img.src=d.logo
    img.classList.add('custom')
  }
}
function edit(s){
  editor.reset()
  logo=null
  current=s||null
  const initial=s||{goal:8,cooldown_minutes:settings.cooldown}
  for(const [k,v] of Object.entries(initial))if(fields.namedItem(k))fields.namedItem(k).value=v??''
  fields.namedItem('pin').required=!s
  fields.namedItem('pin').placeholder=s?'Leave blank to keep current PIN':''
  fields.namedItem('id').readOnly=!!s
  $('#staff-style').checked=!!s?.staff_style
  $('#starters').hidden=!!s
  $('#counter').hidden=!s
  $('#access').hidden=!settings.operator
  $('#wallet-sync').hidden=!settings.wallet&&!settings.apple
  $('#owner-result').hidden=true
  $('#owner-result').textContent=''
  if(s){
    const path='/s/'+s.id
    $('#visit').href=path+'?manual=1'
    $('#join-image').src='/join/'+s.id+'.png'
    $('#save-qr').href='/join/'+s.id+'.png?download=1'
    const staffPath='/staff/'+s.id+'/scan'
    $('#staff-link').href=staffPath
    $('#staff-setup').src='/staff-setup/'+s.id+'.png'
    $('#staff-url').textContent=(settings.origin||location.origin)+staffPath
    $('#public-url').textContent=(settings.origin||location.origin)+path
    $('#issue').textContent=s.has_owner?'Replace owner key':'Create owner key'
  }else $('#visit').removeAttribute('href')
  preview()
}
async function load(){
  settings=await request()
  $('#auth').hidden=true
  $('#exit').hidden=$('#studio').hidden=false
  $('#add').hidden=!settings.operator
  $('#sync').textContent=['Web cards active',settings.wallet?'Google Wallet active':'',settings.apple?'Apple Wallet active':'',
    settings.operator?settings.pending+' pending updates':''].filter(Boolean).join(' · ')
  $('#shops').innerHTML=settings.shops.map(s=>`<div class="shop"><strong>${esc(s.name)}</strong><span>${s.cards} cards</span><span>${s.stamps} stamps today</span><span>${s.rewards} redeemed</span><button>Edit ↗</button></div>`).join('')
  document.querySelectorAll('.shop button').forEach((b,i)=>b.onclick=()=>{edit(settings.shops[i]);editor.scrollIntoView()})
  $('#log').innerHTML=settings.log.map(e=>`<div class="event"><strong>${esc(e.shop_id)}</strong><span>${esc(e.action)} ${esc(e.reason||'')}</span><time>${new Date(e.at).toLocaleString()}</time></div>`).join('')||'No activity yet.'
}
$('#auth').onsubmit=async e=>{
  e.preventDefault()
  key=$('#key').value
  try{await load();$('#key').value='';edit(settings.shops[0])}catch(err){say(err.message)}
}
$('#exit').onclick=()=>location.replace('/admin')
$('#refresh').onclick=()=>load().catch(e=>say(e.message))
$('#add').onclick=()=>{edit();editor.scrollIntoView()}
editor.oninput=preview
shine(mount)
$('#logo').onchange=()=>{
  const file=$('#logo').files[0]
  if(!file){logo=null;return preview()}
  if(file.size>1048576){$('#logo').value='';logo=null;preview();return say('Choose an image under 1 MB.')}
  const reader=new FileReader()
  reader.onload=()=>{logo=reader.result;$('#remove').checked=false;preview()}
  reader.readAsDataURL(file)
}
editor.onsubmit=async e=>{
  e.preventDefault()
  const data=read()
  try{
    const result=await request(data)
    if(result.sync)fetch('/api/admin/sync',{method:'POST',headers:{'Content-Type':'application/json','X-Admin-Key':key},body:'{}',keepalive:true}).catch(()=>{})
    await load()
    edit(settings.shops.find(s=>s.id===data.id))
    say('Shop saved')
  }catch(err){say(err.message)}
}

const presets={chai:[8,'Free bun maska'],rose:[6,'Free brownie'],mint:[7,'Free fresh juice'],aurora:[10,'Free cappuccino']}
for(const b of document.querySelectorAll('[data-template]'))b.onclick=()=>{
  const theme=b.dataset.template
  fields.namedItem('theme').value=theme
  fields.namedItem('goal').value=presets[theme][0]
  fields.namedItem('reward_text').value=presets[theme][1]
  preview()
}
$('#copy-url').onclick=async()=>{
  try{await navigator.clipboard.writeText($('#public-url').textContent);say('Shop link copied')}
  catch{window.prompt('Copy shop link',$('#public-url').textContent)}
}
$('#issue').onclick=async()=>{
  if(!current||!settings.operator)return
  if(current.has_owner&&!confirm('Replacing the owner key will disable the previous key immediately. Continue?'))return
  const shop=current
  $('#issue').disabled=true
  try{
    const {key:secret}=await request({id:shop.id},'/owner-key')
    shop.has_owner=true
    if(current!==shop)return
    $('#owner-result').textContent='Copy this key now. It is shown only once.\n'+secret
    $('#owner-result').hidden=false
    $('#issue').textContent='Replace owner key'
  }catch(error){say(error.message)}
  finally{$('#issue').disabled=false}
}

$('#wallet-sync').onclick=async()=>{
  if(!current)return
  $('#wallet-sync').disabled=true
  try{
    const res=await fetch('/api/admin/sync',{method:'POST',headers:{'X-Admin-Key':key,'Content-Type':'application/json'},body:JSON.stringify({id:current.id})})
    if(!res.ok)throw Error('Wallet sync failed. Check the deployment settings.')
    await load()
    say('Wallet sync requested')
  }catch(error){say(error.message)}
  finally{$('#wallet-sync').disabled=false}
}

$('#copy-staff').onclick=async()=>{
  const link=$('#staff-url').textContent
  try{await navigator.clipboard.writeText(link);say('Staff link copied')}
  catch{window.prompt('Copy staff link',link)}
}
