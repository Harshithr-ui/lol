import {reduced,draw} from './card.js'
import {themes,number} from './theme.js'
const impact='cubic-bezier(.2,1.4,.3,1)'
const play=(el,frames,duration,delay=0,easing='ease-out')=>el.animate(frames,{duration,delay,easing,fill:'backwards'})
const fade=el=>play(el,[{opacity:0},{opacity:1}],200)
export function slam(el){
  if(reduced())return fade(el)
  const ios=/iPhone|iPad|iPod/.test(navigator.userAgent)||(/Macintosh/.test(navigator.userAgent)&&navigator.maxTouchPoints>1)
  if(ios){
    const target=el.closest('.stack')||el.parentElement
    play(target,[{scale:1},{scale:1.04},{scale:1}],230,280)
  }else navigator.vibrate?.(30)
  play(el,[{opacity:0,transform:'translateY(-40px) scale(1.7)',filter:'blur(6px)'},{opacity:1,transform:'none',filter:'blur(0)'}],380,0,impact)
}
export function staffMotion(overlay) {
  if(reduced())return fade(overlay)
  slam(overlay.querySelector('#seal'))
  play(overlay.querySelector('path'),[{strokeDasharray:'1',strokeDashoffset:1},{strokeDasharray:'1',strokeDashoffset:0}],370,300)
}
function burst(slot) {
  for(let i=-1;i<10;i++){
    const ring=i===-1
    const dot=document.createElement('span')
    dot.style.cssText='position:absolute;pointer-events:none;border-radius:50%;'+(ring?'inset:0;border:1px solid currentColor':'width:5px;height:5px;background:currentColor')
    slot.append(dot)
    const theta=i*Math.PI/5
    const end=ring?'scale(1.8)':`translate(${Math.cos(theta)*slot.offsetWidth}px,${Math.sin(theta)*slot.offsetWidth}px)`
    play(dot,[{opacity:1,transform:'none'},{opacity:0,transform:end}],600,300).onfinish=()=>dot.remove()
  }
}
function confetti(mount,colors) {
  const canvas=document.createElement('canvas')
  canvas.width=mount.clientWidth+64
  canvas.height=mount.clientHeight+140
  canvas.style.cssText='position:absolute;left:-32px;top:-70px;pointer-events:none'
  mount.append(canvas)
  const ctx=canvas.getContext('2d')
  const parts=Array.from({length:40},(_,i)=>({x:Math.random()*2-1,y:Math.random()*1.3+.5,c:colors[i%colors.length]}))
  const start=performance.now()
  function frame(now){
    const t=(now-start)/1300
    if(t>1||!canvas.isConnected||reduced()){canvas.remove();return}
    ctx.clearRect(0,0,canvas.width,canvas.height)
    for(const p of parts){
      ctx.save()
      ctx.translate(canvas.width*(.5+t*p.x*.71),canvas.height*(.54-p.y*t+1.95*t*t))
      ctx.rotate(t*12*p.x)
      ctx.fillStyle=p.c
      ctx.globalAlpha=1-t
      ctx.fillRect(-3,-5,6,10)
      ctx.restore()
    }
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}
function celebrate(mount,d,banner){
  const slots=mount.querySelectorAll('.slot')
  slots.forEach((slot,i)=>play(slot,[{transform:'none'},{transform:'scale(1.12)'},{transform:'none'}],350,i*60))
  const last=slots[slots.length-1]
  play(last,[{transform:'scale(1)'},{transform:'scale(1.25)'},{transform:'none'}],600,600)
  play(last.querySelector('strong'),[{opacity:0},{opacity:1}],250,650)
  const sweep=mount.querySelector('.sweep')
  play(sweep,[{transform:'translateX(-120%)'},{transform:'translateX(120%)'}],1050,530)
  confetti(mount,themes[d.theme].slice(2))
  banner.hidden=false
  play(banner,[{opacity:0,transform:'translateY(30px)'},{opacity:1,transform:'none'}],450,1100,impact)
}
function fresh(mount,d,old){
  const stack=mount.parentElement
  const ghost=mount.cloneNode(false)
  ghost.removeAttribute('id')
  ghost.className='ghost'
  ghost.setAttribute('aria-hidden','true')
  ghost.inert=true
  ghost.append(mount.firstElementChild)
  stack.append(ghost)
  play(ghost,[{transform:'none'},{offset:.37,transform:'translateY(-24px) rotateX(8deg)',boxShadow:'0 42px 55px #35120055',opacity:1},
    {transform:'translateY(66%) rotateX(180deg) scale(.82)',opacity:0}],950).onfinish=()=>ghost.remove()
  draw(mount,d,true)
  play(mount,[{opacity:0,transform:'translateY(24px) scale(.94)',filter:'blur(6px)'},{opacity:1,transform:'none',filter:'blur(0)'}],600,700)
  const label=mount.querySelector('.back .num'),value=number(d.card_number)
  label.textContent=''
  for(let i=1;i<=value.length;i++)setTimeout(()=>label.textContent=value.slice(0,i),850+30*i)
  const chip=document.querySelector('#completed')
  play(chip,[{opacity:0,transform:'translateY(12px)'},{opacity:1,transform:'none'}],300,1100)
  const final=chip.textContent
  chip.textContent=old.completed_count+' completed'
  setTimeout(()=>{if(mount.contains(label))chip.textContent=final},1260)
}
export function update(mount,d,old){
  const banner=document.querySelector('#banner')
  if(reduced()||d.revision!==old.revision){
    draw(mount,d,true)
    return fade(mount)
  }
  if(d.card_number>old.card_number)return fresh(mount,d,old)
  draw(mount,d,true)
  const slot=mount.querySelectorAll('.slot')[d.stamps-1]
  if(!slot)return
  play(mount,[{transform:'none'},{offset:.25,transform:'rotateX(4deg)'},{offset:.82,transform:'rotateX(4deg)'},{transform:'none'}],1100)
  slam(slot.querySelector('.mark')||slot)
  burst(slot)
  play(slot.querySelector('.wash'),[{opacity:0},{opacity:.16}],400,300)
  const count=document.querySelector('#count')
  const previous=count.cloneNode()
  previous.removeAttribute('id')
  previous.textContent=old.stamps+' / '+d.goal+' stamps'
  previous.style.cssText='position:absolute;width:100%;top:0;left:0'
  count.append(previous)
  const current=document.createElement('span')
  current.textContent=count.firstChild.textContent
  current.style.display='block'
  count.firstChild.replaceWith(current)
  play(previous,[{transform:'none'},{transform:'translateY(-110%)'}],400,400).onfinish=()=>previous.remove()
  play(current,[{transform:'translateY(110%)'},{transform:'none'}],400,400)
  if(d.state==='reward_ready'){
    banner.hidden=true
    setTimeout(()=>{if(slot.isConnected)celebrate(mount,d,banner)},1100)
  }
}
