const evolution=(()=>{
const $=id=>document.getElementById(id)
const colors=['#64758a','#3569cb','#008374','#bf6718']
let gaTimer,data
function stop(){
 searchReplay.pause()
 clearInterval(gaTimer)
 gaTimer=null
 $('auto').textContent='播放进化'
}
const sum=a=>a.reduce((x,y)=>x+y,0), mean=a=>sum(a)/a.length, fmt=x=>Number(x).toFixed(2)
const table=(head,rows)=>'<table><tr>'+head.map(x=>'<th>'+x+'</th>').join('')+'</tr>'+rows.map(r=>'<tr>'+r.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</table>'
function plot(id,series,n,limit,percent=false){
 const vals=series.flatMap(s=>s[1]), lo=percent?0:Math.min(...vals), hi=percent?100:Math.max(...vals,lo+0.01)
 const X=i=>60+500*i/(limit-1),Y=v=>180-155*(v-lo)/(hi-lo)
 let svg='<svg viewBox="0 0 590 214" font-size="13" fill="#536b7d">'
 for(let i=0;i<=4;i++){
  const v=lo+(hi-lo)*i/4,y=Y(v),j=Math.round(i*(limit-1)/4)
  svg+='<path stroke="#dee7ed" d="M60 '+y+'H560"/><text x="54" y="'+(y+4)+'" text-anchor="end">'+Number(v.toFixed(2))+'</text><text x="'+X(j)+'" y="203" text-anchor="middle">'+(j+(1))+'</text>'
 }
 series.forEach(([label,a,c,dashed],k)=>{
  const b=a.slice(0,n),x=X(b.length-1),y=Y(b.at(-1))
  svg+='<polyline fill="none" stroke="'+c+'" stroke-width="2.4" stroke-dasharray="'+(dashed?'7 5':'none')+'" points="'+b.map((v,i)=>X(i)+','+Y(v)).join(' ')+'"/><circle cx="'+x+'" cy="'+y+'" r="3" fill="'+c+'"/>'
 })
 $(id).innerHTML=series.map(([l,a,c,dashed])=>'<b style="color:'+c+'"><i style="display:inline-block;width:22px;vertical-align:middle;border-top:3px '+(dashed?'dashed':'solid')+' currentColor"></i> '+l+' '+Number(a[n-1].toFixed(2))+(percent?'%':'')+'</b>').join('')+svg+'</svg>'
}
function generation(g){
 const h=data.trace, z=h[g-1]
 $('prev').disabled=g===1; $('next').disabled=g===h.length
 $('gen').value=g
 $('glabel').textContent='第 '+g+' / '+h.length+' 代'
 $('event').innerHTML=z.events.map((e,i)=>'<option value="'+i+'">子代 '+(i+1)+(e.cut?' · 交叉':'')+(e.mutated?' · 变异':'')+(String(e.raw)!==String(e.child)?' · 修复':'')+'</option>').join('')
 $('event').value=z.events.map(e=>Number(!!e.cut)+Number(e.mutated)+2*Number(String(e.raw)!==String(e.child))).reduce((a,v,i,arr)=>v>arr[a]?i:a,0)
 genes()
 plot('curve',[
   ['标准历史最优',data.standard.slice(1),colors[1]],
   ['改进历史最优',data.improved.slice(1),colors[2]],
   ['标准当代均值',data.standardMeans,colors[1],true],
   ['改进当代均值',h.map(z=>mean(z.scores)),colors[2],true]
 ],g,h.length)
 $('pop').innerHTML='<h2>改进 GA · 当代种群按 F 升序排列</h2>历史最优配时 '+z.best.join(' / ')+' 秒。金色行直接复制到下一代，排序后名次可能变化。'+table(['排名','北','东','南','西','F'],z.pop.map((p,i)=>[i+1,...p,fmt(z.scores[i])])).replace('</tr><tr>','</tr><tr class="gold">')
 if(g===h.length)stop()
}
function genes(){
 const z=data.trace[$('gen').value-1],e=z.events[$('event').value]
 const row=(l,p,style)=>'<div><b class="label">'+l+'</b>'+p.map((v,i)=>'<span class="gene" style="background:'+style(i)+'">'+v+'</span>').join('')+'</div>'
 const blue='#dceaff',green='#bdece0',origin=i=>e.cut&&i>=e.cut?green:blue
 $('genes').innerHTML='<p>每次随机抽两个个体，取 F 较小者为父代。基因顺序为北、东、南、西（秒）。</p>'+row('父代 A',e.a,()=>blue)+row('父代 B',e.b,()=>green)+row(e.cut?'切点 '+e.cut:'未交叉',e.crossed,origin)+row(e.mutated?'变异后':'未变异',e.raw,i=>e.raw[i]!==e.crossed[i]?'#ffd49b':origin(i))+row(String(e.raw)===String(e.child)?'无需修复':'修复后',e.child,i=>e.raw[i]!==e.child[i]?'#ffd49b':'#edf2f4')+'交叉概率 '+fmt(e.pc*100)+'% · 变异概率 '+fmt(z.pm*100)+'%<br>绿灯合计 '+sum(e.raw)+' → '+sum(e.child)+' 秒。橙色标出本步改变的值。'
}
$('event').onchange=genes
$('gen').oninput=e=>{stop();generation(+e.target.value)}
$('prev').onclick=()=>{stop();generation(Math.max(1,$('gen').value-1))}
$('next').onclick=()=>{stop();generation(Math.min(data.trace.length,+$('gen').value+1))}
$('auto').onclick=()=>{
 if(gaTimer)return stop()
 if(+$('gen').value===data.trace.length)generation(1)
 $('auto').textContent='暂停'
 gaTimer=setInterval(()=>generation(+$('gen').value+1),1200)
}

$('controls').inert=true
function load(record){
 stop()
 if(!record?.trace?.length || !record.standardMeans || !record.standard || !record.improved) throw Error('缺少进化记录')
 data=record
 $('controls').inert=false; $('gen').max=data.trace.length
 generation(1)
 searchReplay.load(record.trace)

}
document.querySelectorAll('#pages button').forEach((button,i)=>button.onclick=()=>{
 stop()
 if(state.playing) togglePlay()
 document.querySelectorAll('.view').forEach((v,j)=>v.hidden=i!==j)
 document.querySelectorAll('#pages button').forEach(b=>b.classList.toggle('active',button===b))
 document.body.dataset.tab=i
 if(i===1) searchReplay.start()
 window.scrollTo(0,0)
})
return {load,pause:stop}
})()

