const searchReplay = (() => {
  const el = id => document.getElementById(id)
  const slider = el('seekSearch'), button = el('playSearch'), svg = el('space')
  let history = [], index = 0, timer, low, high
  const pause = () => {
    clearInterval(timer)
    timer = null
    button.textContent = index === history.length-1 ? '重新播放' : '播放搜索'
  }
  function draw(n, animate=false) {
    if (!history.length) return
    index = Math.max(0, Math.min(n, history.length-1))
    const z = history[index], prev = history[index-1]
    const axis = el('direction').selectedIndex
    const x = plan => 65+(plan[axis]-8)*15
    const y = f => 263-223*(f-low)/(high-low)
    const pos = (z,i) => [x(z.pop[i]),y(z.scores[i])]
    slider.value = index+1
    el('backSearch').disabled = !index
    el('nextSearch').disabled = index===history.length-1
    if (el('nextSearch').disabled || !timer) pause()
    el('searchGen').textContent = '第 '+(index+1)+' / '+history.length+' 代'
    el('fitness').textContent = '最优 F  '+z.scores[0].toFixed(3)
    el('timing').innerHTML = z.pop[0].map((v,i)=>'<b>'+ '北东南西'[i]+' '+v+'s</b>').join('')
    el('diversity').textContent = '当代平均 F '+(z.scores.reduce((a,b)=>a+b)/z.scores.length).toFixed(3)+'　不同方案 '+new Set(z.pop.map(String)).size+' / '+z.pop.length
    let html='<text x="12" y="17">目标函数 F ↓</text>'
    for(let i=0;i<=4;i++){
      const f=low+(high-low)*i/4, h=y(f)
      html+='<path stroke="#dce6ec" d="M65 '+h+'H665"/><text text-anchor="end" x="54" y="'+(h+5)+'">'+f.toFixed(1)+'</text>'
    }
    for(let i=0;i<=8;i++){
      html+='<text text-anchor="middle" x="'+(65+i*75)+'" y="288">'+(8+i*5)+'</text>'
    }
    html+='<text text-anchor="middle" x="365" y="314">'+el('direction').value+'（秒）</text>'
    html+='<polyline fill="none" stroke="#008477" stroke-width="2.5" stroke-dasharray="5 4" points="'+history.slice(0,index+1).map(r=>pos(r,0).join(',')).join(' ')+'"/>'
    // 每代先保留精英，再按生成顺序追加子代。按配时配对，避免把排序名次当作血缘。
    const origins = prev ? [{child:prev.pop[0],a:prev.pop[0]},...prev.events] : []
    const groups = new Map()
    const duration = Math.min(650,Number(el('rateSearch').value)*.68)
    z.pop.forEach((plan,i)=>{
      const point=pos(z,i), key=point.join(',')
      if(!groups.has(key)) groups.set(key,[])
      groups.get(key).push(i)
      if(!animate || !prev) return
      const k=origins.findIndex(e=>String(e.child)===String(plan))
      if(k<0)return
      const parent=origins.splice(k,1)[0].a
      const j=prev.pop.findIndex(p=>String(p)===String(parent))
      if(j<0)return
      const from=pos(prev,j)
      html+='<circle r="6" fill="#4284db" opacity="0"><set attributeName="opacity" to=".65" dur="'+duration+'ms"/><animateTransform attributeName="transform" type="translate" from="'+from.join(' ')+'" to="'+point.join(' ')+'" dur="'+duration+'ms"/></circle>'
    })
    html+='<g class="targets">'
    for(const [point,ids] of [...groups].reverse()){
      const best=ids[0]===0
      html+='<g data-ids="'+ids.join(',')+'" transform="translate('+point+')" tabindex="0">'+
        (best?'<path d="M0 -12L12 0 0 12 -12 0Z" fill="#007a69"/>':'<circle r="9" fill="#376dc4" stroke="white"/>')+
        (ids.length>1?'<text text-anchor="middle" y="4" fill="white" font-size="11">'+ids.length+'</text>':'')+'</g>'
    }
    svg.innerHTML=html+'</g>'
    if(animate){
      svg.setCurrentTime(0)
      svg.querySelector('.targets').animate([{opacity:0},{opacity:1}],{delay:duration*.75,duration:duration*.25,fill:'backwards'})
    }
    function inspect(ids){
      el('inspect').textContent='北 / 东 / 南 / 西（秒）　'+[...new Set(ids.map(i=>z.pop[i].join(' / ')+'　F '+z.scores[i].toFixed(3)))].join('；')
    }
    inspect([0])
    svg.querySelectorAll('[data-ids]').forEach(g=>{
      g.onmouseenter=g.onclick=g.onfocus=()=>inspect(g.dataset.ids.split(','))
    })
  }
  function start(){
    if(!history.length || timer) return
    if(index===history.length-1) draw(0)
    button.textContent='暂停搜索'
    timer=setInterval(()=>draw(index+1,true),Number(el('rateSearch').value))
  }
  button.onclick=()=>timer?pause():start()
  el('backSearch').onclick=()=>{pause();draw(index-1)}
  el('nextSearch').onclick=()=>{pause();draw(index+1,true)}
  slider.oninput=()=>{pause();draw(Number(slider.value)-1)}
  el('direction').onchange=()=>draw(index)
  el('rateSearch').onchange=()=>{if(timer){pause();start()}}
  function load(trace){
    pause()
    history=trace
    slider.max=trace.length
    const values=trace.flatMap(r=>r.scores)
    low=Math.floor(Math.min(...values))
    high=Math.max(low+1,Math.ceil(Math.max(...values)))
    draw(0)
    if(document.body.dataset.tab==='1')start()
  }
  return {load,pause,start}
})()
