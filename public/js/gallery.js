import {themes} from './theme.js'
for(const name in themes) {
  document.body.insertAdjacentHTML('beforeend','<h2>'+name+'</h2>')
  for(let i=0;i<=8;i++) document.body.insertAdjacentHTML('beforeend',`<img loading="lazy" src="/img/hero/demo-${name}/${i}.png?v=2-${i}-${i===8?'reward_ready':'active'}" alt="${i} stamps">`)
}
