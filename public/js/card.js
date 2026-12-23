import {themes,number,mark,angle,rough,esc} from './theme.js'
const star='<path d="M0 -12 Q1 -1 10 0 Q1 1 0 12 Q-1 1 -10 0 Q-1 -1 0 -12"/>'
const stars=[[90,111,1],[150,91,.55],[486,107,1.25],[425,82,.6],[74,231,.5],[500,228,.6]]
// Fine engraved waves follow the moving light on the card.
const waves=`<svg class="waves" viewBox="0 0 580 366" aria-hidden="true"><g stroke="currentColor" fill="none" stroke-width=".7">
  ${Array.from({length:32},(_,i)=>`<path d="M${-60+i*5} 390 C ${20+i*3} ${170+i*5}, ${250-i} ${405+i}, ${385-i*6} 390"/>
  <path d="M${265+i*8} -15 C ${497+i*4} ${16-i*3}, ${405+i*6} ${85+i*3}, 620 ${182+i*3}"/>`).join('')}</g></svg>`
const icon=`<svg class="stars" viewBox="0 0 580 366" fill="currentColor">${stars.map(([x,y,k])=>`<g transform="translate(${x} ${y}) scale(${k})">${star}</g>`).join('')}</svg>`
function title(d) {
  const name=d.name, word=d.accent_word?.trim()
  const at=word?name.toLowerCase().lastIndexOf(word.toLowerCase()):-1
  const html=at<0?esc(name):esc(name.slice(0,at))+'<em>'+esc(name.slice(at,at+word.length))+'</em>'+esc(name.slice(at+word.length))
  return `<b class="title" style="font-size:${Math.min(18,155/name.length)}cqw">${html}</b>`
}
function slots(d) {
  const cols=d.goal===9?3:Math.ceil(d.goal/2)
  return `<span class="slots" style="--cols:${cols};--size:${d.goal===9?11:Math.min(16,78/cols)}cqw">${Array.from({length:d.goal},(_,i)=>{
    const last=i===d.goal-1
    return `<span class="slot ${last?'free':''} ${i<d.stamps?'inked':''}"><span class="wash"></span>
      ${last?'<strong>FREE</strong>':i<d.stamps?`<svg class="mark" viewBox="0 0 100 100">${mark([...d.name][0],angle(d.seed,i))}</svg>`:''}</span>`
  }).join('')}</span>`
}
export function draw(mount,d,back=false) {
  const [bg,ink,a,b,c,e]=themes[d.theme]
  for(const [key,v] of Object.entries({bg,ink,a,b,c,e}))mount.style.setProperty('--'+key,v)
  mount.dataset.theme=d.theme
  const mesh='<span class="mesh"></span><span class="grain"></span><span class="shine"></span>'
  const badge=d.has_logo?'/img/logo/'+d.slug+'.png?r='+d.revision:'/cup.svg'
  const num='<span class="num">'+number(d.card_number)+'</span>'
  mount.innerHTML=`<button class="card ${back?'flipped':''}" aria-label="Flip ${esc(d.name)} loyalty card, ${d.stamps} of ${d.goal} stamps">
    <span class="face front">${mesh}${waves}${icon}
      <span class="top"><span>Member card</span>${num}</span>
      <img class="emblem ${d.has_logo?'custom':''}" src="${badge}" alt="">
      ${title(d)}
      <span class="welcome">Welcome to the club</span>
      <span class="ornament">✦</span>
    </span>
    <span class="face back">${mesh}
     <svg class="rim" viewBox="0 0 580 366"><defs>${rough}<path id="rim" d="M32 20H548Q560 20 560 32V334Q560 346 548 346H32Q20 346 20 334V32Q20 20 32 20Z"/></defs>
     <text fill="currentColor" font-size="9" letter-spacing="2.3"><textPath href="#rim" textLength="1760">${'THANK YOU FOR BEING A REGULAR · '.repeat(8)}</textPath></text></svg>
     <span class="top"><span>${d.stamps} / ${d.goal} stamps</span>${num}</span>
     ${slots(d)}<em style="font-size:${Math.min(6,140/d.reward_text.length)}cqw">${esc(d.reward_text)}</em>
     <span class="sweep"></span>
    </span></button>`
  const card=mount.firstElementChild
  card.onclick=()=>card.classList.toggle('flipped')
  return card
}
export const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches
export function shine(mount) {
  function move(x,y) {
    if(reduced())return
    mount.style.setProperty('--x',Math.min(1,Math.max(-1,x))*45+'%')
    mount.style.setProperty('--y',Math.min(1,Math.max(-1,y))*25+'%')
  }
  mount.onpointermove=e=>{
    const r=mount.getBoundingClientRect()
    move(2*(e.clientX-r.left)/r.width-1,2*(e.clientY-r.top)/r.height-1)
  }
  mount.onpointerleave=()=>move(0,0)
  mount.addEventListener('touchmove',e=>mount.onpointermove(e.touches[0]),{passive:true})
  mount.addEventListener('touchend',()=>move(0,0),{passive:true})
  const listen=()=>window.addEventListener('deviceorientation',e=>move(e.gamma/25,(e.beta-45)/35))
  const permission=window.DeviceMotionEvent?.requestPermission?window.DeviceMotionEvent:window.DeviceOrientationEvent
  if(!permission?.requestPermission)return listen()
  const button=document.querySelector('#shine')
  if(!button||reduced())return
  button.hidden=false
  button.onclick=async()=>{
    try{
      if(await permission.requestPermission()==='granted'){
        listen()
        button.textContent='Shine enabled'
        button.disabled=true
        return
      }
    }catch{}
    button.textContent='Slide to shine'
    button.disabled=true
  }
}

