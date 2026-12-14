'use strict';
const $ = s => document.querySelector(s);
const state = {
  meta: null, sources: {}, currentFile: 'model.py', metrics: null,
  queueTimeline: [], t: 0, playing: false, timer: null,
  resultsRevealed: false,
  compareSignature: null,   // 对比表生成时的条件签名；用于判断是否过期
  ablationRows: [],         // 消融实验逐次累积的行
};
let changeTimer = null;
function scheduleOptimize(target){
  clearTimeout(changeTimer);
  changeTimer = setTimeout(() => runOptimize(target), 350);
}

/* =====================================================================
   代码行 → 白话解释（行号严格对应 D:\traffic-signal-ga\ 下的真实文件）
   ===================================================================== */
const CODE_INFO = {
  'model.py': [
    {s:23,e:30,t:'场景与流量定义',d:'定义四个方向和三种场景的小时流量。<b>第二行的路口流量、场景下拉、北向+50% 改的就是这里的 rates</b>。每秒到达概率 = 流量 ÷ 3600。'},
    {s:32,e:47,t:'信号与算法参数',d:'信号周期 C=100s，每相位损失 3s（黄2+全红1），4 相位共 12s，所以<b>绿灯总和 = 100−12 = 88s</b>，每相位限制 8~48s。W1/W2/W3 是目标函数 F 的权重。'},
    {s:54,e:65,t:'随机数发生器 LCG',d:'线性同余随机数：同一个 seed 产生同一串车流，保证三种算法在<b>完全相同的车流</b>下公平对照，结果也能复现。'},
    {s:72,e:86,t:'相位 C_i=(g_i,R_i,q_i,θ_i)',d:'信号相位的数据结构：每个方向记录绿灯 g、红灯 R、到达率 q、损失 θ。make_phases 把配时方案变成四个相位对象。'},
    {s:99,e:111,t:'车辆到达抽样',d:'按各方向流量逐秒抽样车辆。<b>这里决定了每个方向的车流强弱</b>——北向流量调大，后面 GA 就会把更多绿灯分给北向。'},
    {s:114,e:126,t:'信号相位状态',d:'<b>路口动画就是按这个函数点灯的</b>：第 t 秒处于哪个相位、绿灯还是黄灯。每个相位占「绿灯 g + 黄2 + 全红1」秒，四段循环构成 100 秒周期。'},
    {s:133,e:174,t:'离散时间排队仿真',d:'仿真主循环：每秒车辆到达入队 → 若本相位是绿灯且到放行时刻，队首车辆离开 → 累计等待、排队、通行量，最后算出目标函数 <b>F = 0.5D + 0.3Q − 0.02V</b>。右侧的四个指标都出自这里。'},
    {s:186,e:200,t:'个体约束与随机个体',d:'可行性检查：每个绿灯 8~48s 且总和=88s。随机可行个体从 (8,8,8,8) 出发，把剩余 56 秒随机分配出去。'},
    {s:203,e:213,t:'可行解修复',d:'改进 GA 的第 4 个机制：越界或周期失衡的子代先裁剪到上下界，再把总和调回 88s，<b>修好而不是丢弃</b>。'},
  ],
  'fixed_timing.py': [
    {s:14,e:19,t:'固定配时基准',d:'最简单的方法：<b>不做任何搜索</b>，直接评估四方向等分的 (22,22,22,22)。它就是用来衡量 GA 到底改进了多少的对照组。'},
  ],
  'standard_ga.py': [
    {s:19,e:20,t:'固定的概率参数',d:'标准 GA 的特点：交叉概率固定 <b>0.75</b>、变异概率固定 <b>0.24</b>，不随搜索过程变化，这是它与改进 GA 的核心差别之一。'},
    {s:23,e:32,t:'标准 GA 主函数与适应度',d:'fitness 用字典缓存，避免同一个方案重复仿真。遗传算法要最小化的就是 model.py 里算出的 F。'},
    {s:34,e:36,t:'初始种群',d:'种群共 16 个个体：第 1 个是等分配时作为保底，其余 15 个是随机可行方案。'},
    {s:43,e:54,t:'主循环与选择',d:'每一代按 F 排序，更新全局最优并记录首次收敛代数；用<b>二元锦标赛</b>选父代——随机抽两个，保留 F 更小的那个。'},
    {s:56,e:74,t:'交叉 / 变异 / 违规替换',d:'按固定概率做单点交叉和两点变异。注意第 73~74 行：<b>子代一旦不可行，直接用父代替换</b>（没有修复），这正是标准 GA 的短板。'},
  ],
  'improved_ga.py': [
    {s:20,e:32,t:'改进 GA 主函数与四个开关',d:'四个布尔参数对应四项改进。<b>全设为 False 就是标准 GA</b>；单独关掉一个，就是一项消融实验。左侧的四个开关直接控制这里。'},
    {s:57,e:60,t:'种群多样性（改进2需要）',d:'多样性 = 不同方案数 ÷ 种群规模。数值越低说明种群越趋同（越早熟），就该加大变异跳出局部最优。'},
    {s:68,e:73,t:'改进点1 · 自适应交叉',d:'两个父代适应度差异越大，交叉概率越高（0.55~0.95），鼓励优秀父代组合；差异小则降低交叉，保护已有好解。'},
    {s:75,e:79,t:'改进点2 · 自适应变异',d:'种群多样性越低，变异概率越高（0.18~0.83），用更大的扰动避免早熟收敛。'},
    {s:81,e:83,t:'改进点3 · 精英保留',d:'历代最优个体<b>直接进入下一代</b>，不会被交叉或变异破坏，保证最优解只进不退。'},
    {s:100,e:103,t:'改进点4 · 可行解修复',d:'子代越界或周期失衡时调用 repair_plan 修好它，而不是像标准 GA 那样丢弃，<b>保留了搜索信息</b>，收敛更快。'},
    {s:50,e:108,t:'改进 GA 主循环',d:'每一代先按 F 排序并更新全局最优，再依次执行选择、自适应交叉、自适应变异、精英保留与可行解修复。最优值逐代下降，形成左侧的收敛曲线。'},
  ],
  'main.py': [
    {s:16,e:20,t:'算法注册表',d:'把三种算法注册成一张表：<b>固定配时 / 标准GA / 改进GA</b>，对比表就是逐个调用它们得到的。'},
    {s:23,e:49,t:'主程序 · 全场景对比',d:'对每个场景、每种算法、每个 seed 各自仿真，再对 3 个种子取平均，输出等待、排队、通行量、收敛代数。<b>左侧对比表就是这段代码的运行结果</b>。'},
  ],
};

function infoFor(file, line){
  const list = CODE_INFO[file] || [];
  return list.find(b => line >= b.s && line <= b.e) || null;
}
function infoText(file, s, e){
  const b = infoFor(file, s);
  return b ? `<b>${b.t}（第 ${b.s}–${b.e} 行）</b><br>${b.d}` : '';
}

async function api(path){
  if(location.pathname.includes('/web/static/')) return simulateRequest(path);
  const r = await fetch(path);
  const d = await r.json();
  if (d.error) throw new Error(d.error);
  return d;
}

/* ======================= 代码面板已移除 =======================
   界面不再显示右侧源码面板，以下函数保留为空操作，
   避免各处联动调用因找不到页面元素而报错。算法与仿真逻辑完全不受影响。 */
function renderTabs(){}
function renderCode(file){}
async function showCode(file, s, e, explain){}

/* ======================= 左侧可视化 ======================= */
function flows(){ return [0,1,2,3].map(i => +document.getElementById('flow-'+i).value); }
function setFlows(arr){
  arr.forEach((v,i) => {
    const el = document.getElementById('flow-'+i);
    if (el){ el.value = v; document.getElementById('flow-val-'+i).textContent = v + ' 辆/h'; }
  });
}
function buildFlowSliders(){
  const rates = state.meta.scenes[$('#scene').value];
  $('#flow-sliders').innerHTML = state.meta.directions.map((d,i) =>
    `<div class="flow-item"><div class="dir">${d}</div>
      <input type="range" id="flow-${i}" min="0" max="1000" step="10" value="${rates[i]}">
      <div class="val" id="flow-val-${i}">${rates[i]} 辆/h</div></div>`).join('');
  $('#flow-sliders').querySelectorAll('input').forEach(inp => {
    inp.addEventListener('input', () => {
      document.getElementById('flow-val-'+inp.id.split('-')[1]).textContent = inp.value + ' 辆/h';
      scheduleOptimize(['model.py',99,111]);
    });
  });
}

function renderPlan(d, revealed){
  const show = revealed !== false;
  $('#plan-algo-tag').textContent = show ? (({fixed:'固定配时',standard:'标准GA',improved:'改进GA'})[d.algo]) : '待播放';
  $('#plan-bars').innerHTML = state.meta.directions.map((name,i) => {
    const g = show ? d.plan[i] : 0;
    return `<div class="plan-row" data-i="${i}"><span>${name}</span>
      <div class="plan-track"><div class="plan-fill" style="width:${g/48*100}%"></div></div>
      <span class="plan-val">${show ? g+'s' : '— s'}</span></div>`;
  }).join('');
  $('#plan-bars').querySelectorAll('.plan-row').forEach(el => el.addEventListener('click', e => {
    e.stopPropagation();
    const i = +el.dataset.i;
    showCode('model.py',114,126,`<b>${state.meta.directions[i]}向绿灯 ${show ? d.plan[i]+' 秒' : '待播放后显示'}</b><br>signal_state() 按配时表逐秒决定哪个方向放行：绿灯 → 黄 2s → 全红 1s，四方向循环。`);
  }));
}
function renderCondition(d){
  const el = $('#condition-strip'); if (!el) return;
  const algoName = ({standard:'标准GA', improved:'改进GA', fixed:'固定配时'})[d.algo] || d.algo;
  const f = flows().join(' / ');
  el.innerHTML = `<span>场景 <b>${$('#scene').value}</b></span>
    <span>算法 <b>${algoName}</b></span>
    <span>种子 <b>${$('#seed').value || 42}</b></span>
    <span>流量(北/东/南/西) <b>${f}</b></span>`;
}
function renderMetrics(d, revealed){
  const show = revealed !== false;
  $('#metrics').innerHTML = `
    <div class="metric"><b>${show ? d.D : '—'}</b><span>平均等待 s/辆</span></div>
    <div class="metric"><b>${show ? d.A : '—'}</b><span>平均排队 辆</span></div>
    <div class="metric"><b>${show ? d.Q : '—'}</b><span>最大排队 辆</span></div>
    <div class="metric"><b>${show ? d.V : '—'}</b><span>通行量 辆/h</span></div>`;
}
function revealResults(){
  if (!state.metrics || state.resultsRevealed) return;
  state.resultsRevealed = true;
  renderPlan(state.metrics, true);
  renderMetrics(state.metrics, true);
}
function renderConvergence(d, visible){
  const cv = $('#convergence'), ctx = cv.getContext('2d'), W = cv.width, H = cv.height;
  ctx.clearRect(0,0,W,H);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0,0,W,H);
  const pad = {l:102,r:28,t:24,b:52};
  const plotW = W-pad.l-pad.r, plotH = H-pad.t-pad.b;
  const h = d.history || [];

  // 纵轴范围（上下留一点边距）
  let lo = h.length ? Math.min(...h) : 0, hi = h.length ? Math.max(...h) : 1;
  if (hi === lo) hi = lo+1;
  const span = hi-lo, padY = span*0.06; lo -= padY; hi += padY;
  const X = i => pad.l + plotW*(h.length>1 ? i/(h.length-1) : 0);
  const Y = v => pad.t + plotH*(1-(v-lo)/(hi-lo));

  // 横向网格 + 纵轴刻度（5 档，标出多个数值）
  ctx.font = '18px Consolas'; ctx.textBaseline = 'middle';
  for (let k=0;k<=4;k++){
    const val = lo+(hi-lo)*k/4, y = Y(val);
    ctx.strokeStyle = '#dce6ec'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(pad.l,y); ctx.lineTo(W-pad.r,y); ctx.stroke();
    ctx.fillStyle = '#486077'; ctx.textAlign = 'right';
    ctx.fillText(val.toFixed(1), pad.l-8, y);
  }

  // 坐标轴
  ctx.strokeStyle = '#a6b8c6'; ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(pad.l,pad.t); ctx.lineTo(pad.l,pad.t+plotH); ctx.lineTo(W-pad.r,pad.t+plotH);
  ctx.stroke();

  // 横轴刻度（代数）
  const lastGen = Math.max(0, h.length-1);
  ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  for (let k=0;k<=4;k++){
    const gen = Math.round(lastGen*k/4), x = pad.l+plotW*k/4;
    ctx.strokeStyle = '#a6b8c6';
    ctx.beginPath(); ctx.moveTo(x,pad.t+plotH); ctx.lineTo(x,pad.t+plotH+5); ctx.stroke();
    ctx.fillStyle = '#486077'; ctx.fillText(String(gen), x, pad.t+plotH+12);
  }

  // 轴标题
  ctx.fillStyle = '#24445c'; ctx.font = '18px sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.fillText('进化代数（代）', pad.l+plotW/2, H-8);
  ctx.save();
  ctx.translate(16, pad.t+plotH/2); ctx.rotate(-Math.PI/2);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('目标函数 F', 0, 0);
  ctx.restore();

  // 未播放或无迭代：只显示带刻度的空坐标系，不加提示文字
  const count = Math.max(0, Math.min(h.length, visible === undefined ? h.length : visible | 0));
  if (h.length<=1 || count===0){ $('#conv-info').textContent = ''; return; }

  // 曲线随播放逐代显示
  ctx.strokeStyle = '#167e72'; ctx.lineWidth = 2.2; ctx.beginPath();
  for (let i=0;i<count;i++){ i ? ctx.lineTo(X(i),Y(h[i])) : ctx.moveTo(X(i),Y(h[i])); }
  ctx.stroke();
  const ci = Math.min(d.convergence||0, h.length-1);
  if (ci < count){ ctx.fillStyle = '#c0392b'; ctx.beginPath(); ctx.arc(X(ci),Y(h[ci]),4.5,0,7); ctx.fill(); }
  if (count >= h.length){
    $('#conv-info').textContent = `最优 F=${d.F} · 第 ${d.convergence} 代收敛`;
  }else{
    $('#conv-info').textContent = `第 ${count-1}/${h.length-1} 代 · 当前最优 F=${h[count-1].toFixed(3)}`;
  }
}
function syncConvergence(){
  if (!state.metrics) return;
  const h = state.metrics.history || [];
  const count = h.length;
  renderConvergence(state.metrics, count);
}
function buildQueueTimeline(d){
  const q = [0,0,0,0], tl = [], ps = d.per_second || [], sch = d.schedule || [];
  for (let t=0;t<600;t++){
    for (let i=0;i<4;i++) q[i] += (ps[t] && ps[t][i]) || 0;
    const cur = sch[t % sch.length] || [0,0];
    if (cur[1] === 2 && t % 2 === 0 && q[cur[0]] > 0) q[cur[0]]--;
    tl.push([...q]);
  }
  state.queueTimeline = tl;
  $('#timeline').max = tl.length;
}
/* ===== 路口实时仿真：完全复刻 junction-lab 原项目 ui.js 的连续动画机制 =====
   车辆是持续存在的对象（含距离 d），每帧按 dt 平滑往前开：
   远处驶来(d大) → 排队停在停止线(d≈62) → 绿灯放行(d 减小) → 穿过路口(d<0) → 对面驶出(d<-360)移除 */
const SIM = {
  rates: [360,360,360,360], plan: [22,22,22,22],
  t: 0,                         // 仿真秒数（tick 推进）
  queues: [[],[],[],[]],        // 各方向排队车辆 {d,color}
  depart: [],                   // 已放行、正在穿过路口的车辆 {i,d,color}
  rng: null, colorSeed: 0.5,
  last: 0, prev: 0,             // 计时（毫秒）
};
const SIM_NAMES = ['北','东','南','西'];
const SIM_SPEED = 50, SIM_STOP = 62, SIM_GAP = 20;
function simRnd(){ SIM.rng = (Math.imul(1664525,SIM.rng)+1013904223)>>>0; return SIM.rng/4294967296; }

// 复刻原项目 signal()：给定配时方案与秒数，返回 [相位, 灯色(2绿1黄0红)]
function simSignal(plan, t){
  let k = t % 100;
  for (let i=0;i<4;i++){
    if (k < plan[i]+3) return [i, k<plan[i]?2 : k<plan[i]+2?1:0];
    k -= plan[i]+3;
  }
  return [3,0];
}
// 重置仿真（切换场景/算法/配时后调用）
function resetSim(){
  SIM.rates = flows();
  SIM.plan = state.metrics ? state.metrics.plan.slice() : [22,22,22,22];
  SIM.t = 0; SIM.queues = [[],[],[],[]]; SIM.depart = [];
  SIM.rng = 301 >>> 0; SIM.colorSeed = 0.5;
  SIM.last = performance.now(); SIM.prev = performance.now();
}
// 每秒推进：车辆到达抽样 + 绿灯放行（与 model.generate_arrivals / 原项目 tick 一致）
function simTick(){
  if(SIM.t>=state.metrics.per_second.length)return;
  const [p,l] = simSignal(SIM.plan, SIM.t);
  for (let i=0;i<4;i++){
    if (state.metrics.per_second[SIM.t]?.[i]){
      SIM.queues[i].push({ d: 210 + (i%2)*120, color: simRnd() });
    }
    if (i===p && l===2 && SIM.t%2===0 && SIM.queues[i].length){
      SIM.depart.push({ ...SIM.queues[i].shift(), i });
    }
  }
  SIM.t++;
  if(SIM.t>=state.metrics.per_second.length){
    state.playing=false; $('#play').textContent='开始';
  }
}
// 按 dt 平滑推进所有车辆位置（原项目 draw() 的核心）
function simAdvance(dt){
  SIM.queues.forEach((q,i)=>q.forEach((car,j)=>{
    car.d = Math.max(SIM_STOP + j*SIM_GAP, car.d - dt*SIM_SPEED);
  }));
  SIM.depart.forEach(car=>{ car.d -= dt*SIM_SPEED; });
  SIM.depart = SIM.depart.filter(car=>car.d > -360);
}
// 在已 rotate 到某方向的坐标系里画车（复刻原项目 vehicle()：三色车身 + 浅色车窗）
function simVehicle(ctx, i, d, v){
  ctx.save();
  ctx.rotate(i*Math.PI/2);
  ctx.fillStyle = v<.4 ? '#2157ad' : v<.7 ? '#c15c15' : '#006c63';
  ctx.fillRect(-25, -d-7, 11, 18);
  ctx.fillStyle = '#e2f2ff'; ctx.fillRect(-24, -d+1, 9, 4);   // 车窗
  ctx.restore();
}
// 绘制路口（复刻原项目 draw()：浅色底 + 四个旋转路面 + 斑马线 + 圆点信号灯 + 车辆）
function drawIntersection(){
  const cv = $('#intersection'); if (!cv) return;
  const ctx = cv.getContext('2d'), W = cv.width, H = cv.height;
  const cx = W/2, cy = H/2;
  const t = SIM.t, [phase, light] = simSignal(SIM.plan, t);
  ctx.clearRect(0,0,W,H);
  ctx.fillStyle = '#eff6f8'; ctx.fillRect(0,0,W,H);
  ctx.save();
  ctx.translate(cx, cy);
  // 四个方向的进口道：各画在 y∈[-360,-35]，rotate 拼成十字
  for (let i=0;i<4;i++){
    ctx.save(); ctx.rotate(i*Math.PI/2);
    ctx.fillStyle = '#9eb2c2'; ctx.fillRect(-40,-360,80,325);
    ctx.fillStyle = '#f9fcff'; ctx.fillRect(-1,-360,2,306);        // 车道中心线
    for (let k=0;k<8;k++){ ctx.fillStyle = '#ffffff'; ctx.fillRect(-35+k*9,-52,5,10); } // 斑马线
    const lamp = ['#ff635c','#ffc436','#1ae2a3'][phase===i ? light : 0];
    ctx.fillStyle='#19364b'; ctx.beginPath(); ctx.arc(-54,-63,10,0,Math.PI*2); ctx.fill();
    ctx.fillStyle = lamp; ctx.beginPath(); ctx.arc(-54,-63,7,0,7); ctx.fill(); // 圆点信号灯
    ctx.restore();
  }
  ctx.fillStyle = '#9eb2c2'; ctx.fillRect(-40,-40,80,80);          // 路口中心
  // 车辆：排队的 + 放行的（放行的压上层）
  SIM.queues.forEach((q,i)=>q.forEach(car=>simVehicle(ctx,i,car.d,car.color)));
  SIM.depart.forEach(car=>simVehicle(ctx,car.i,car.d,car.color));
  ctx.restore();
  // 方向标签（位置与原项目一致）
  ctx.fillStyle = '#24445c'; ctx.font = 'bold 16px sans-serif';
  [[cx+50,24],[W-27,cy-6],[cx-57,H-10],[12,cy-6]].forEach(([x,y],i)=>ctx.fillText(SIM_NAMES[i],x,y));
  // 状态文字（与原项目一致：T+X s　X向绿灯/黄灯/全红）
  const status = 'T+'+t+' s　'+(light ? SIM_NAMES[phase]+(light===2?'向绿灯':'向黄灯') : '全红');
  $('#status').textContent = status;
  $('#status').dataset.light=light;
  $('#queues').textContent = '排队（辆）　'+SIM.queues.map((q,i)=>SIM_NAMES[i]+' '+q.length).join('　');
  $('#phase-badge').textContent = `第 ${phase+1}/4 相位 · ${SIM_NAMES[phase]}向${light===2?'绿灯':light===1?'黄灯':'全红'} · t=${t}s`;
  $('#clock').textContent = `t = ${t}s`;
}
// 连续动画主循环（原项目 frame()：requestAnimationFrame 驱动，tick 按秒、draw 按帧）
let simRAF = null;
function simFrame(now){
  if (state.playing){
    const ms = +$('#speed').value;
    const dt = Math.min(1, (now-(SIM.prev||now))/ms);
    if (now-SIM.last >= ms){ simTick(); SIM.last = now; }
    simAdvance(dt);
    $('#timeline').value = Math.min(SIM.t, +$('#timeline').max);
    drawIntersection();
    revealResults();
    syncConvergence();
  }
  SIM.prev = now;
  simRAF = requestAnimationFrame(simFrame);
}
// 拖动时间轴：从 0 快速重放到指定秒，再绘制
function seekTo(t){
  SIM.t = 0; SIM.queues = [[],[],[],[]]; SIM.depart = []; SIM.rng = 301>>>0;
  for (let s=0;s<t;s++){ simTick(); simAdvance(1); }
  SIM.last = performance.now(); SIM.prev = performance.now();
  $('#timeline').value = t; drawIntersection();
  if (t > 0) revealResults();
  syncConvergence();
}

let revision=0;
async function runOptimize(codeTarget){
  const rev=++revision;
  evolution.pause();
  $('#notice').textContent='正在更新配时和种群记录…';
  try {
  const algo = $('#algo').value, scene = $('#scene').value;
  const seed = $('#seed').value || 42, flow = flows().join(',');
  const url = `/api/optimize?evolution=1&scene=${encodeURIComponent(scene)}&algo=${algo}&seed=${seed}&flow=${flow}`;
  const d = await api(url);
  if(rev!==revision)return;
  evolution.load(d.evolution);
  $('#notice').textContent='';
  if(state.metrics && state.experimentKey!==conditionSignature()){
    state.ablationRows=[];renderAblation([]);
    $('#north-table tbody').innerHTML='';
  }
  state.experimentKey=conditionSignature();
  state.metrics = d;
  state.resultsRevealed = false;
  state.playing = false; $('#play').textContent = '开始';
  renderCondition(d); renderPlan(d, true); renderMetrics(d, true); renderConvergence(d, d.history.length); buildQueueTimeline(d);
  resetSim(); state.t = 0; $('#timeline').value = 0; drawIntersection();
  const targets = {fixed:['fixed_timing.py',14,19], standard:['standard_ga.py',43,74], improved:['improved_ga.py',50,108]};
  const tg = codeTarget || targets[algo];
  showCode(tg[0], tg[1], tg[2]);
  markCompareStale();
  } catch(error) {
    if(rev===revision) $('#notice').textContent='更新失败，请用新版启动脚本重新启动服务。'+error.message;
  }
}

/* 对比表过期检测：场景/流量/种子任一变化，且表格已生成过数据 → 标记为旧数据 */
function conditionSignature(){
  return $('#scene').value + '|' + flows().join(',') + '|' + ($('#seed').value || 42);
}
function markCompareStale(){
  if (state.compareSignature == null) return;   // 还没运行过对照实验
  const stale = state.compareSignature !== conditionSignature();
  const tbl = $('#compare-table'), flag = $('#compare-stale');
  if (tbl) tbl.classList.toggle('stale', stale);
  if (flag) flag.hidden = !stale;
}
/* ======================= 事件绑定 ======================= */
function linkCode(sel, file, s, e, explain){
  const el = $(sel); if (!el) return;
  el.addEventListener('click', () => showCode(file, s, e, explain));
}
function bindEvents(){
  $('#scene').addEventListener('change', () => {
    clearTimeout(changeTimer);
    setFlows(state.meta.scenes[$('#scene').value]);
    showCode('model.py',23,30);
    runOptimize(['model.py',23,30]);
  });
  $('#seed').addEventListener('input', () => {
    if ($('#seed').value === '') return;
    scheduleOptimize(['model.py',54,65]);
  });
  $('#seed').addEventListener('change', () => {
    clearTimeout(changeTimer);
    runOptimize(['model.py',54,65]);
  });
  $('#flow-boost').addEventListener('click', () => {
    clearTimeout(changeTimer);
    const f = flows(); f[0] = Math.min(1000, Math.round(f[0]*1.5)); setFlows(f);
    showCode('model.py',99,111,'<b>北向流量 +50%</b><br>改的是 generate_arrivals 使用的 rates[0]。重新优化后，GA 会自动把更多绿灯分配给北向。');
    runOptimize(['model.py',99,111]);
  });
  $('#flow-reset').addEventListener('click', () => {
    clearTimeout(changeTimer);
    setFlows(state.meta.scenes[$('#scene').value]);
    showCode('model.py',23,30); runOptimize(['model.py',23,30]);
  });
  $('#algo').addEventListener('change', () => {
    clearTimeout(changeTimer);
    const f = ({fixed:'fixed_timing.py',standard:'standard_ga.py',improved:'improved_ga.py'})[$('#algo').value];
    showCode(f, null, null); runOptimize();
  });
  $('#optimize').addEventListener('click', e => { e.stopPropagation(); clearTimeout(changeTimer); runOptimize(); });
  $('#convergence').addEventListener('click', e => {
    e.stopPropagation();
    const f = ({fixed:'fixed_timing.py',standard:'standard_ga.py',improved:'improved_ga.py'})[$('#algo').value];
    showCode(f, 43, f==='standard_ga.py'?54:108, '<b>GA 主循环</b><br>每代：按 F 排序 → 更新全局最优 → 选择 → 交叉 → 变异 → 修复/替换，最优值逐步下降，形成这条收敛曲线。');
  });

  // 播放控制（junction-lab 连续动画）
  $('#play').addEventListener('click', e => { e.stopPropagation(); togglePlay(); });
  $('#map-step').addEventListener('click', e => { e.stopPropagation(); step(); });
  $('#speed').addEventListener('change', () => { SIM.last = performance.now(); SIM.prev = performance.now(); });
  $('#timeline').addEventListener('input', e => {
    e.stopPropagation(); seekTo(+e.target.value);
  });
  $('#card-map').addEventListener('click', e => {
    if (e.target.id === 'intersection' || e.target.closest('.map-wrap') || e.target.closest('.map-head'))
      showCode('model.py',114,126);
  });

  // 对比表
  $('#compare-run').addEventListener('click', async () => {
    const scene = encodeURIComponent($('#scene').value);
    const flow = encodeURIComponent(flows().join(','));
    const seed = $('#seed').value || 42;
    const d = await api(`/api/compare?scene=${scene}&flow=${flow}&seed=${seed}`);
    renderCompare(d.rows);
    state.compareSignature = conditionSignature();
    markCompareStale();   // 刚算完，清除过期标记
    showCode('main.py',23,49);
  });
  // 消融
  $('#ablation-run').addEventListener('click', async () => {
    const cross = +$('#tg-cross').checked, mut = +$('#tg-mut').checked;
    const elite = +$('#tg-elite').checked, repair = +$('#tg-repair').checked;
    const scene = encodeURIComponent($('#scene').value);
    const flow = encodeURIComponent(flows().join(','));
    const seed = $('#seed').value || 42;
    const url = `/api/ablation?scene=${scene}&flow=${flow}&seed=${seed}&cross=${cross}&mut=${mut}&elite=${elite}&repair=${repair}`;
    const d = await api(url);
    const row = d.row;
    // 同一勾选组合已存在则更新该行，否则追加
    const idx = state.ablationRows.findIndex(r => r.signature === row.signature);
    if (idx >= 0) state.ablationRows[idx] = row;
    else state.ablationRows.push(row);
    renderAblation(state.ablationRows);
    showCode('improved_ga.py',20,32,'<b>'+row.name+'</b><br>这是按你当前勾选（'+row.detail+'）真实运行的结果，'+d.seeds.join('、')+' 三个种子平均。点其他勾选组合再运行，会追加新行供横向对比。');
  });
  $('#ablation-clear').addEventListener('click', () => {
    state.ablationRows = [];
    renderAblation([]);
  });
  // 北向演示
  $('#north-run').addEventListener('click', async () => {
    const scene = encodeURIComponent($('#scene').value);
    const flow = encodeURIComponent(flows().join(','));
    const seed = $('#seed').value || 42;
    const d = await api(`/api/northboost?scene=${scene}&flow=${flow}&seed=${seed}`);
    renderNorth(d.rows);
    showCode('improved_ga.py',68,79,'<b>北向 +50% 验证</b><br>在当前场景/流量/种子基础上把北向再放大 50%，F 里「最大排队 Q」和「平均等待 D」的权重促使 GA 把更多绿灯分给北向——这就是自适应。');
  });

  // 卡片整体联动
  linkCode('#card-scene','model.py',23,30);
  linkCode('#card-plan','model.py',133,174);
  linkCode('#card-compare','main.py',16,49);
  linkCode('#card-north','improved_ga.py',20,32);
  $('#ablation-toggles').querySelectorAll('label').forEach(l => {
    l.addEventListener('click', e => {
      e.stopPropagation();
      showCode(l.dataset.code, +l.dataset.start, +l.dataset.end);
    });
  });
}
function togglePlay(){
  if(SIM.t>=state.metrics.per_second.length)seekTo(0);
  state.playing = !state.playing;
  $('#play').textContent = state.playing ? '暂停' : '继续';
  SIM.last = performance.now(); SIM.prev = performance.now();
  if (state.playing){
    revealResults();
    
  }
}
function step(){
  simTick(); simAdvance(1);
  state.t = SIM.t; $('#timeline').value = Math.min(SIM.t, +$('#timeline').max);
  drawIntersection(); revealResults(); syncConvergence();
}

function renderCompare(rows){
  const algoFile = {固定配时:'fixed_timing.py',标准GA:'standard_ga.py',改进GA:'improved_ga.py'};
  $('#compare-table tbody').innerHTML = rows.map(r =>
    `<tr data-algo="${r.algo}"><td>${r.scene}</td><td><b>${r.algo}</b></td>
      <td>${r.D}</td><td>${r.A}</td><td>${r.Q}</td><td>${r.V}</td><td>${r.conv}</td></tr>`).join('');
  $('#compare-table').querySelectorAll('tbody tr').forEach(tr => tr.addEventListener('click', e => {
    e.stopPropagation();
    const a = tr.dataset.algo, f = algoFile[a];
    const rg = a==='固定配时'?[14,19]:a==='标准GA'?[43,74]:[50,108];
    showCode(f, rg[0], rg[1], `<b>${a} · ${tr.children[0].textContent}</b><br>平均等待 ${tr.children[2].textContent}s，最大排队 ${tr.children[4].textContent}，通行量 ${tr.children[5].textContent} 辆/h。数据由 main.py 调用该算法实时计算。`);
  }));
}
function renderAblation(rows){
  const tbody = $('#ablation-table tbody');
  if (!rows.length){
    tbody.innerHTML = '<tr><td colspan="9" class="empty"></td></tr>';
    return;
  }
  tbody.innerHTML = rows.map(r =>
    `<tr data-code="${(r.code||[20,32]).join(',')}" data-name="${r.name}" data-detail="${r.detail||''}"><td><b>${r.name}</b></td>
      <td><small class="cfg-detail">${r.detail||'—'}</small></td><td>${r.plan.join('/')}</td>
      <td>${r.D}</td><td>${r.Q}</td><td>${r.V}</td><td>${r.conv}</td><td>${r.seed_scores?.map((f,i)=>r.seeds[i]+'：'+f.toFixed(3)).join(' / ') ?? '请重启新版服务'}</td><td>${r.F.toFixed(3)}</td></tr>`).join('');
  $('#ablation-table').querySelectorAll('tbody tr').forEach(tr => tr.addEventListener('click', e => {
    e.stopPropagation();
    const n = tr.dataset.name, detail = tr.dataset.detail;
    const code = (tr.dataset.code || '20,32').split(',').map(Number);
    showCode('improved_ga.py', code[0], code[1], `<b>${n}</b><br>${detail}<br>平均等待 ${tr.children[3].textContent}s，第 ${tr.children[6].textContent} 代收敛，F=${tr.children[7].textContent}（3 种子平均）。不同组合的结果逐行累积，可横向对比每项改进的作用。`);
  }));
}
function renderNorth(rows){
  $('#north-table tbody').innerHTML = rows.map(r =>
    `<tr><td>${r.label}</td><td>${r.rates.join('/')}</td><td><b>${r.plan.join('/')}</b></td>
      <td>${r.D}</td><td>${r.V}</td></tr>`).join('');
}

(async function init(){
  try{
    state.meta = await api('/api/meta');
    buildFlowSliders(); renderTabs(); bindEvents();
    await showCode('model.py',23,30);
    await runOptimize();
    drawIntersection();
    // 默认不自动播放：等待用户点击「开始」后再启动动画
    state.playing = false; $('#play').textContent = '开始';
    SIM.last = performance.now(); SIM.prev = performance.now();
    requestAnimationFrame(simFrame);
  }catch(err){
    console.error('加载失败：', err);
    alert('加载失败：' + err.message);
  }
})();


