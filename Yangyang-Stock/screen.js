const $=s=>document.getElementById(s),day=$('day'),esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;'),code=r=>r[0].slice(0,8),name=r=>esc(r[0].slice(9)),pct=n=>(n>0?'+':'')+n.toFixed(2)+'%',color=n=>n>0?'up':n<0?'down':'',labels=['全部样本','B1 巨量低吸','B2 超跌反转','砖型图转红','双重共振','放量突破','仅差一项'],rules=[['成交量处于 250 日前 5%','10 日阳线多于阴线','10 日阳量大于阴量','短期趋势线高于多空线','J < 13','DIF > 0','涨幅在 ±2% 内','振幅 ≤ 7%'],['昨日 J < 13','涨幅 > 3.96%','成交量大于昨日','当日 J < 55','昨日最高价 / 收盘价 < 1.2']],opts=['lo','hi','vol','j','amp'],bins=['<−5','−5~−2','−2~0','平盘','0~2','2~5','≥5'],bucket=n=>n< -5?0:n< -2?1:n<0?2:n===0?3:n<2?4:n<5?5:6
function flags(r){let a=r[12]===255,b=r[13]===31,x=!!r[11];return [true,a,b,x,(a||b)&&x,!!r[16],!a&&!b&&[255-r[12],31-r[13]].some(v=>v&&!(v&(v-1)))]}
let all=[],list=[],tab=0,sort=0,dir=-1,page=0,bin=-1,watch=false,stars=new Set(),picked=new Set(),size=20
try{stars=new Set(JSON.parse(localStorage.getItem('yy.stock.v1')||'[]'))}catch{}

const H=[1,3,5,10],strategies=labels.slice(1,6),fmt=n=>n.toLocaleString('en-US'),win=c=>c[1]?(100*c[2]/c[1]).toFixed(1)+'%':'—',avg=c=>c[1]?pct(c[3]/c[1]):'—'
let meta,kind='stock',days=[],info={},idx=0,mode=3,after=false,active=1,seq=0,stats=[],timeline=[],windowDays=[]
const total=(d,k,h)=>info[d].stats[k][h]
const current=()=>info[days[idx]],on=(id,v)=>$(id).classList.toggle('on',!!v)
const value=(k,d)=>$(k).value===''?d:+$(k).value
async function json(url){let res=await fetch(url,{cache:'no-cache'});if(!res.ok)throw Error(res.status);return res.json()}
async function boot(){
 try{
 meta=await json('./meta.json');$('strategy').value=1
 $('time').innerText='盘后数据　'+meta.time+' 北京时间'
 strategies.forEach((s,i)=>$('strategy').add(new Option(s,i)))
 await choose(location.hash==='#etf'?'etf':'stock')
 }catch(e){failed(e)}
}
function failed(e){$('notice').innerHTML='数据未能加载，请检查网络或稍后重试。 <button onclick="location.reload()">重新加载</button>';$('desk').hidden=true;console.error(e)}
async function choose(k){
 if(!meta)return
 let d=day.value;kind=k;info=meta[k];days=Object.keys(info).sort()
 day.replaceChildren(...days.slice().reverse().map(t=>new Option(t,t)))
 on('stock',k==='stock');on('etf',k==='etf')
 $('lookup').value='';$('market').value='';$('market').options[3].hidden=k==='etf';$('q').value=''
 history.replaceState(null,'','#'+kind)
 await show(d&&info[d]?d:days.at(-1))
}
async function show(d){
 const ticket=++seq
 idx=days.indexOf(d);day.value=d
 $('prev').disabled=idx===0;$('next').disabled=idx===days.length-1
 $('save').disabled=true;$('notice').innerText='正在调取 '+d+' 交易日数据…';$('desk').hidden=true
 try{
 const version='?v='+encodeURIComponent(meta.time)
 const path='./'+kind+'/'
 if(!researchStore[kind])researchStore[kind]=Promise.all(['lab.json','sim.json'].map(file=>json(path+file+version)))
 let [data,score,[byDate,portfolio]]=await Promise.all([json(path+d+'.json'+version),json(path+d+'.scores.json'+version),researchStore[kind]])
 if(score.length!==data.length||!byDate[d])throw Error('Inconsistent data')
 if(ticket!==seq)return
 if(data.length!==current().n)throw Error('snapshot size mismatch')
 all=data;scores=score;analytics=byDate;sim=portfolio;rankPage=0;hoverIndex=-1;picked.clear();$('notice').innerText='';$('desk').hidden=false
 $('origin').innerText=current().replay?'历史补算':'收盘存档'
 $('coverage').innerText='有效 '+fmt(all.length)+' / 目录 '+fmt(current().total)
 summary();draw();charts();if(mode===3)drawLab()
 }catch(e){if(ticket===seq)failed(e)}
}
function step(n){show(days[Math.max(0,Math.min(days.length-1,idx+n))])}
day.onchange=()=>show(day.value)
function view(k){
 if(!meta||$('desk').hidden)return
 $('lab').hidden=k!==3;$('legacy').hidden=k===3;$('save').hidden=k===3
 $('labBtn').classList.toggle('selected',k===3)
 mode=k;watch=k===2;after=k===1
 if(watch){tab=0;$('q').value=''}
 for(let [i,id] of ['scan','research','watch'].entries())$(id).classList.toggle('selected',i===k)
 $('researchPane').hidden=k!==1
 $('metric').value=k===1?'2':'-1'
 if(mode===3)drawLab();else{charts();columns(after)}
}
function summary(){
 let ups=all.filter(r=>r[2]>0).length,dns=all.filter(r=>r[2]<0).length,flat=all.length-ups-dns,mean=all.reduce((a,r)=>a+r[2],0)/all.length
 $('marketBreadth').innerHTML=`等权涨跌 <span class="${color(mean)}">${pct(mean)}</span>　上涨 ${(100*ups/all.length).toFixed(1)}%`
 $('ticker').innerHTML=[['有效标的',fmt(all.length),''],['等权涨跌',pct(mean),color(mean)],['上涨占比',(100*ups/all.length).toFixed(1)+'%',''],['上涨',fmt(ups),'up'],['下跌',fmt(dns),'down'],['平盘',fmt(flat),'']].map(a=>'<div><small>'+a[0]+'</small><b class="'+a[2]+'">'+a[1]+'</b></div>').join('')+'<div><small>涨跌分布　'+days[idx]+'</small><div class="meter">'+[ups,flat,dns].map(v=>'<i style="flex:'+v+'"></i>').join('')+'</div></div>'
}
function sensitivity(k,h){
 const valid=windowDays.map(d=>[d,...total(d,k,h)]).filter(a=>a[2]>0)
 const byCount=aggregate(k,h),peak=valid.slice().sort((a,b)=>b[2]-a[2])[0]
 const dailyMean=mean(valid.map(a=>a[4]/a[2]))
 const dayWin=mean(valid.map(a=>a[3]/a[2]))
 return {peak,byCount,dailyMean,dayWin,valid}
}
function matrixValue(c,k,i){
 let group=sensitivity(k,i)
 if(!c[1])return ['—','—']
 return $('weight').value==='daily'?[pct(group.dailyMean),(100*group.dayWin).toFixed(1)+'%']:[avg(c),win(c)]
}
function showSensitivity(){
 const h=+$('sensH').value
 $('sensitivity').innerHTML=strategies.map((name,k)=>{
 const {peak,byCount:c,dailyMean,valid}=sensitivity(k,h)
 if(!c[1])return '<div>'+name+'<p>暂无有效样本</p></div>'
 return '<div><label>'+name+'</label>'+(dailyMean*c[3]<0?'<span class="flip">方向反转</span>':'')+'<p>按信号　<b class="'+color(c[3])+'">'+avg(c)+'</b></p><p>按日期　<b class="'+color(dailyMean)+'">'+pct(dailyMean)+'</b></p><small>'+valid.length+' 天 · '+fmt(c[1])+' 次有效信号</small><small>'+peak[0].slice(5)+' 单日占比最高 '+(peak[2]*100/c[1]).toFixed(1)+'%</small></div>'
 }).join('')
}
$('sensH').onchange=showSensitivity;$('weight').onchange=charts
function aggregate(k,h){
 let s=[0,0,0,0]
 for(let d of windowDays)total(d,k,h).forEach((x,i)=>s[i]+=x)
 return s
}
function charts(){
 if(!days.length)return
 let n=+$('period').value
 windowDays=days.slice(Math.max(0,idx+1-n),idx+1)
 stats=strategies.map((_,k)=>H.map((h,i)=>aggregate(k,i)))
 $('strategy').value=active
 $('matrix').innerHTML='<table><thead><tr><th>策略</th>'+H.map(h=>'<th>T+'+h+'</th>').join('')+'</tr></thead><tbody>'+stats.map((a,k)=>'<tr><td class="'+(k===active?'hot':'')+'" onclick="signal('+(k+1)+')">'+strategies[k]+'</td>'+a.map((c,i)=>{
 let [ar,wr]=matrixValue(c,k,i),x=parseFloat(ar)||0,style=c[1]?'background:rgba('+(x>0?'228,71,95':'12,169,137')+','+(0.045+Math.min(.33,Math.abs(x)*.085))+')':''
 return '<td style="'+style+'" title="有效 '+c[1]+' / 信号 '+c[0]+'" onclick="inspectCell('+k+','+i+')"><span class="'+color(x)+'">'+ar+'</span><small>'+wr+'</small></td>'}).join('')+'</tr>').join('')+'</tbody></table>'
 $('sample').innerText=windowDays[0]+' 至 '+windowDays.at(-1)+' · 结算至 '+meta.asof+' · 点击查看缺口'
 $('subtitle').innerText=strategies[active]+' · '+windowDays.length+' 个信号日'
 $('journal').innerHTML='<thead><tr><th>交易日</th><th>信号数</th>'+H.map(h=>'<th>T+'+h+' 涨幅 / 胜率 / 有效数</th>').join('')+'</tr></thead><tbody>'+windowDays.slice().reverse().map(d=>{
 let t=info[d].stats[active];return '<tr onclick="goDay('+days.indexOf(d)+')"><td>'+d+'</td><td>'+t[0][0]+'</td>'+t.map((c,i)=>'<td class="'+color(c[3])+'">'+(!c[0]?'—':!info[d].targets[i]?'未到期':!c[1]?'缺价':avg(c)+'<small>'+win(c)+' · '+c[1]+'</small>')+'</td>').join('')+'</tr>'}).join('')+'</tbody>'
 showSensitivity();if(mode!==3) renderPlot()
}
function inspectCell(k,i){
 active=k;$('metric').value=i;charts()
 let c=stats[k][i],[ar,wr]=matrixValue(c,k,i),pending=windowDays.filter(d=>!info[d].targets[i]).reduce((a,d)=>a+total(d,k,i)[0],0)
 modal('<h2>'+strategies[k]+' · T+'+H[i]+'</h2><p>'+windowDays[0]+' 至 '+windowDays.at(-1)+' 入选的'+(kind==='stock'?'股票':'ETF')+'，'+($('weight').value==='daily'?'先逐日计算后按有效日期等权':'按每次入选等权')+'。</p><div class="returns">'+[['平均涨跌',ar],['胜率',wr],['上涨 / 有效',c[2]+' / '+c[1]],['信号数',c[0]]].map(x=>'<div><small>'+x[0]+'</small><b>'+x[1]+'</b></div>').join('')+'</div><p>未到期 '+pending+' 次，目标日或基准价缺失 '+(c[0]-pending-c[1])+' 次。以上两类均未进入分母。平盘计入有效样本，不计胜。</p><button onclick="openResearch('+k+','+i+')">查看逐日回测 →</button>')
}
function openResearch(k,i){$('dlg').close();view(1);$('metric').value=i;signal(k+1);$('researchPane').scrollIntoView({behavior:'smooth'})}
function goDay(i){tab=active+1;after=true;show(days[i]).then(()=>$('screen').scrollIntoView({behavior:'smooth'}))}
function tip(i){
 let d=timeline[i],m=+$('metric').value,c=total(d,active,Math.max(0,m))
 $('tip').innerText=d+'　'+c[0]+' 次信号　'+(m<0?'':!info[d].targets[m]?'未到期':'均值 '+avg(c)+'　胜率 '+win(c)+'　n='+c[1])
}
function renderPlot(){
 let m=+$('metric').value
 timeline=days.slice(Math.max(0,idx-59),idx+1)
 let a=timeline.map(d=>{let c=total(d,active,Math.max(0,m));return m<0?c[0]:c[1]?c[3]/c[1]:null})
 let width=Math.max(290,$('chart').clientWidth-22),h=180,w=(width-49)/a.length,hi=Math.max(m<0?1:0,...a),lo=Math.min(0,...a),delta=hi-lo||1,y=x=>10+(hi-x)*158/delta,x=i=>44+w*(i+.5)
 let grid=Array.from({length:5},(_,i)=>{let v=lo+delta*i/4;return '<line x1="43" y1="'+y(v)+'" x2="'+width+'" y2="'+y(v)+'" stroke="#263444" stroke-dasharray="3 3"/><text x="39" y="'+(y(v)+4)+'" text-anchor="end">'+(m<0?v.toFixed(0):v.toFixed(1)+'%')+'</text>'}).join('')
 let bars=a.map((v,i)=>'<rect x="'+(x(i)-.34*w)+'" width="'+Math.max(1,.68*w)+'" y="'+(v===null?164:Math.min(y(v),y(0)))+'" height="'+(v===null?4:Math.max(1,Math.abs(y(v)-y(0))))+'" fill="'+(v===null?'#526273':m<0?timeline[i]===days[idx]?'#ffb347':'#438ee5':v>0?'#eb6270':'#18b791')+'"/>').join('')
 let ma=m<0?'<polyline points="'+a.map((v,i)=>[x(i),y(a.slice(Math.max(0,i-4),i+1).reduce((s,n)=>s+n,0)/Math.min(i+1,5))].join(',')).join(' ')+'" stroke="#ffbb58" stroke-width="1.6" fill="none"/>':''
 let hover=a.map((v,i)=>(i%Math.ceil(a.length/(width<480?4:7))===0?'<text x="'+(x(i)-10)+'" y="192">'+timeline[i].slice(5)+'</text>':'')+(timeline[i]===days[idx]?'<line x1="'+x(i)+'" x2="'+x(i)+'" y1="5" y2="176" stroke="#ffb347" stroke-dasharray="3 3"/>':'')+'<rect class="cursor" x="'+(x(i)-w/2)+'" y="0" width="'+w+'" height="'+h+'" onmouseenter="tip('+i+')" onclick="goDay('+days.indexOf(timeline[i])+')"/>').join('')
 $('chart').innerHTML='<svg viewBox="0 0 '+width+' 201" preserveAspectRatio="none" fill="#899caf" font-family="Consolas,monospace" font-size="11">'+grid+bars+ma+hover+'</svg>'
 $('range').innerText=timeline.length+' 日　'+(m<0?'金线 · 5 日均值':'灰色 · 无已结算数据')
 tip(timeline.indexOf(days[idx]))
}
$('period').onchange=charts;$('strategy').onchange=()=>signal(+$('strategy').value+1);$('metric').onchange=renderPlot
window.onresize=()=>{if(!$('desk').hidden){if(mode===3&&study){drawCurve();drawScatter()}else if(timeline.length)renderPlot()}}

function reset(){tab=0;bin=-1;sort=0;dir=-1;for(let k of [...opts,'q','market'])$(k).value='';$('ma').checked=false;$('more').hidden=true;draw()}
function toggleStar(i){let c=code(all[i]);stars.has(c)?stars.delete(c):stars.add(c);try{localStorage.setItem('yy.stock.v1',JSON.stringify([...stars]))}catch{$('notice').innerText='浏览器限制存储，自选仅本次有效'}draw(false)}
function pick(i){if(picked.has(i))picked.delete(i);else if(picked.size<3)picked.add(i);else alert('最多对比三只，请先取消一只');draw(false)}
function tags(r){let f=flags(r);return (f[4]?'<em class="gold">共振</em>':'')+(f[1]?'<em>B1</em>':f[2]?'<em class="blue">B2</em>':'')+(f[3]?'<em>转红</em>':'')+(f[5]?'<em class="gold">突破</em>':'')+(f[6]?'<em class="blue">差一项</em>':'')||'—'}
function spark(r){let a=r[14].slice(-30),l=Math.min(...a),h=Math.max(...a);return '<svg width="94" height="30" viewBox="0 0 94 30"><polyline fill="none" stroke="'+(a.at(-1)>=a[0]?'#e6595b':'#00a081')+'" stroke-width="1.7" points="'+a.map((v,i)=>[i*3.2,28-26*(v-l)/(h-l||1)].join(',')).join(' ')+'"/></svg>'}
function rank(r){let f=flags(r);return (f[4]?4:f[1]||f[2]?3:f[3]||f[5]?2:f[6]?1:0)}
function order(k){dir=sort===k?-dir:-1;sort=k;draw()}

function signal(i){tab=i;if(i>0&&i<=5){active=i-1;charts()}draw()}
function columns(v){after=!!v;sort=0;dir=-1;draw()}
function outcome(r,t){return r[17+t]===null?(current().targets[t]?'缺价':'未到期'):pct(r[17+t])}
function forwardView(r){return '<div class="returns">'+H.map((h,t)=>'<div><small>T+'+h+'　'+(current().targets[t]||'')+'</small><b class="'+color(r[t+17])+'">'+outcome(r,t)+'</b></div>').join('')+'</div>'}
function draw(first=true){
if(first)page=0
on('quotes',!after);on('after',after)
$('tabs').innerHTML=labels.map((s,i)=>'<button class="'+(tab===i?'on':'')+'" onclick="signal('+i+')">'+s+'<b>'+all.filter(r=>flags(r)[i]).length+'</b></button>').join('')
let q=$('q').value.toLowerCase().trim(),value=(k,d)=>$(k).value===''?d:+$(k).value
list=all.filter(r=>flags(r)[tab]&&(!watch||stars.has(code(r)))&&r[0].toLowerCase().includes(q)&&code(r).startsWith($('market').value)&&(bin<0||bucket(r[2])===bin)&&r[2]>=value('lo',-Infinity)&&r[2]<=value('hi',Infinity)&&r[7]>=value('vol',0)&&r[3]<=value('j',Infinity)&&r[6]<=value('amp',Infinity)&&(!$('ma').checked||r[1]>r[15]))
list.sort((a,b)=>(sort&&a[sort]===null)-(sort&&b[sort]===null)||dir*(sort?a[sort]-b[sort]:rank(a)-rank(b))||b[7]-a[7]||code(a).localeCompare(code(b)))
$('watch').textContent=(watch?'★ ':'☆ ')+'自选 '+stars.size
$('advanced').className=opts.some(k=>$(k).value!=='')||$('ma').checked||!$('more').hidden?'on':''
$('compare').textContent='对比 ('+picked.size+'/3)';$('compare').className=picked.size?'primary':''
$('count').innerHTML=(watch?'自选':'结果')+' '+list.length+' 只 '+(bin>=0?'<button onclick="setBin('+bin+')">'+bins[bin]+'% ×</button>':'')
$('save').disabled=!list.length
$('head').innerHTML='<tr><th>自选</th><th>标的 / 代码</th><th>30 日走势</th>'+(after?[[1,'信号日收盘'],[2,'涨跌幅'],[17,'T+1'],[18,'T+3'],[19,'T+5'],[20,'T+10'],[0,'信号']]:[[1,'收盘'],[2,'涨跌幅'],[8,'5 日'],[7,'量比'],[3,'J 值'],[5,'量分位'],[6,'振幅'],[0,'信号']]).map(([k,t])=>'<th><button class="flat" onclick="order('+k+')">'+t+(sort===k?dir===1?' ↑':' ↓':' ↕')+'</button></th>').join('')+'<th>对比</th></tr>'
let pages=Math.max(1,Math.ceil(list.length/size));page=Math.min(pages-1,Math.max(0,page))
$('rows').innerHTML=list.slice(page*size,(page+1)*size).map(r=>{
let i=all.indexOf(r),fav=stars.has(code(r))
return '<tr onclick="detail('+i+')"><td><button aria-label="切换自选" class="flat fav '+(fav?'star':'')+'" onclick="event.stopPropagation();toggleStar('+i+')">'+(fav?'★':'☆')+'</button></td><td><button class="flat" style="text-align:left"><b>'+name(r)+'</b><small>'+esc(code(r).toUpperCase())+'</small></button></td><td>'+spark(r)+'</td><td>'+r[1].toFixed(kind==='stock'?2:3)+'</td>'+(after?'<td class="'+color(r[2])+'">'+pct(r[2])+'</td>'+H.map((h,t)=>'<td class="'+color(r[17+t])+'">'+outcome(r,t)+'</td>').join(''):[2,8].map(k=>'<td class="'+color(r[k])+'">'+pct(r[k])+'</td>').join('')+'<td>'+r[7].toFixed(2)+'×</td><td>'+r[3]+'</td><td>'+r[5]+'%</td><td>'+r[6]+'%</td>')+'<td>'+tags(r)+'</td><td onclick="event.stopPropagation()"><input aria-label="加入对比" type="checkbox" '+(picked.has(i)?'checked':'')+' onchange="pick('+i+')"></td></tr>'}).join('')||'<tr><td colspan="12" style="text-align:center;padding:32px">未找到匹配标的，自选仅显示当日有效标的　<button onclick="reset()">重置筛选</button></td></tr>'
$('pages').innerHTML='<span>第 '+(page+1)+' / '+pages+' 页</span><button class="right" onclick="page--;draw(false)" '+(!page?'disabled':'')+'>上一页</button><button onclick="page++;draw(false)" '+(page===pages-1?'disabled':'')+'>下一页</button>'
}
function modal(html){$('body').innerHTML=html;if(!$('dlg').open)$('dlg').showModal()}
function plot(rs,n=60){
let series=rs.map(r=>{let a=r[14].slice(-n);return a.map(x=>100*(x/a[0]-1))}),colors=['#36d5ac','#83acff','#ffb347'],lo=Math.min(0,...series.flat()),hi=Math.max(0,...series.flat()),y=x=>166-150*(x-lo)/(hi-lo||1)
return '<div class="chart"><p>近 '+n+' 根日线 · 相对首日涨跌幅</p><svg viewBox="0 0 640 186">'+[hi,0,lo].filter((v,i,a)=>a.indexOf(v)===i).map(v=>'<text x="0" y="'+(y(v)+4)+'" font-size="12" fill="#617387">'+v.toFixed(1)+'%</text><path d="M55 '+y(v)+'H635" stroke="#3c5269" stroke-dasharray="4 3"/>').join('')+series.map((a,i)=>'<polyline stroke="'+colors[i]+'" stroke-width="2.5" fill="none" points="'+a.map((x,j)=>[55+j*578/(a.length-1),y(x)].join(',')).join(' ')+'"/>').join('')+'</svg><div class="line">'+rs.map((r,i)=>'<b style="color:'+colors[i]+'">'+name(r)+' '+pct(series[i].at(-1))+'</b>').join('')+'</div></div>'}
function detail(i,n=60){let r=all[i];modal('<h2>'+name(r)+'　<small>'+esc(code(r))+'</small> '+tags(r)+'</h2><div class="line"><b>收盘 '+r[1]+'　<span class="'+color(r[2])+'">'+pct(r[2])+'</span></b><div>'+[10,30,60].map(x=>'<button class="'+(x===n?'on':'')+'" onclick="detail('+i+','+x+')">'+x+' 日</button>').join(' ')+'</div></div>'+forwardView(r)+scorePanel(i)+plot([r],n)+'<div class="line pills"><b>昨 J '+r[4]+' → 今 J '+r[3]+'</b><b>MA20 '+r[15]+'</b><b>20 日涨跌 '+pct(r[9])+'</b><b>距 20 日最高收盘 '+pct(r[10])+'</b></div><p>砖型图首根转红　'+(r[11]?'已触发':'未触发')+'</p><div class="checks">'+rules.map((a,k)=>'<div><h3>'+labels[k+1]+'</h3>'+a.map((s,j)=>'<div>'+((r[12+k]>>(a.length-j-1))&1?'<span class="down">✓ 通过</span>':'<span class="up">× 未过</span>')+'　'+esc(s)+'</div>').join('')+'</div>').join('')+'</div>')}
$('compare').onclick=()=>{let rs=[...picked].map(i=>all[i]);modal('<h2>走势对比</h2>'+(rs.length?plot(rs)+'<div class="scroll"><table><tr><th>标的</th><th>5 日</th><th>20 日</th><th>量比</th><th>振幅</th></tr>'+rs.map(r=>'<tr><td>'+name(r)+'</td><td>'+pct(r[8])+'</td><td>'+pct(r[9])+'</td><td>'+r[7]+'</td><td>'+r[6]+'%</td></tr>').join('')+'</table></div><button onclick="picked.clear();draw(false);$(\'dlg\').close()">清空对比</button>':'请勾选表格最右侧的复选框，可跨页选择最多三只。'))}


function help(){modal('<h2>研究口径</h2><h3>交易日与数据池</h3><p>按沪市指数实际交易日排列。A 股排除 ST 和退市标记，ETF 使用沪深场内基金目录。逐只校验日期、价格、成交量及至少 250 根日线。股票和 ETF 分开统计，使用搜狐日线按昨收等比前复权。ETF 的收益是场内价格变化，可能受折溢价影响。</p><h3>信号判定</h3><p>B1 巨量低吸与 B2 超跌反转使用详情中的全部条件。J 使用 KDJ(9,3,3)。砖型图用 4 日 RSV 的 SMA4 加双重 SMA6 减 14，负值截零，从不升转为上升时触发。B1 或 B2 与转红同日出现计为双重共振。放量突破要求收盘超过前 20 日最高价，成交量至少为前 5 日均量的 1.5 倍。仅差一项是 B1、B2 均未命中，且一组只少一个条件，不单独计为策略。</p><h3>回测怎么读</h3><p>以交易日选择器为信号区间终点，统计至最新行情已到期的样本。T+n 涨跌幅为第 n 个市场交易日收盘价除以信号日收盘价减 1。每次入选等权，重复入选各算一次。胜率为正收益次数除以有效次数，平盘不计胜。未到期或目标日无报价不参与分母，点击矩阵可查看缺失数。回测使用整个资产类别，表格搜索、市场和条件筛选仅改变下方明细。</p><p>回算期采用当前目录与可用证券，有幸存者偏差。存档后保留当日信号，跟踪后续收益。历史收益不计费用、滑点和涨跌停成交约束，信号日收盘价不一定能成交。日期等权先求每天的平均收益与胜率，再对有样本的日期取平均。它衡量信号后价格变化，不能代表真实账户收益。</p>')}
function csv(title,cells){
 let a=document.createElement('a')
 let text=cells.map(row=>row.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n')
 a.href=URL.createObjectURL(new Blob(['\ufeff'+text],{type:'text/csv;charset=utf-8'}));a.download='羊羊选股-'+kind+'-'+day.value+'-'+title+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)
}
$('save').onclick=()=>csv('筛选明细',[['交易日','标的','收盘','涨跌%','5日%','20日%','量比','J','昨J','量分位%','振幅%','距20日最高收盘%','MA20',...labels.slice(1),...H.map(h=>'T+'+h)],...list.map(r=>[day.value,r[0],...[1,2,8,9,7,3,4,5,6,10,15].map(i=>r[i]),...flags(r).slice(1).map(x=>x?'是':'否'),...H.map((h,t)=>outcome(r,t))])])
$('download').onclick=()=>csv('逐日回测',[['选股日','策略','周期','目标日','信号','有效','上涨','平均涨跌','胜率','未到期','缺价'],...windowDays.flatMap(d=>strategies.flatMap((s,k)=>H.map((h,t)=>{let c=total(d,k,t),end=info[d].targets[t];return [d,s,h,end||'',...c.slice(0,3),avg(c),win(c),end?0:c[0],end?c[0]-c[1]:0]})))])
$('advanced').onclick=()=>{$('more').hidden=!$('more').hidden;draw(false)}
$('reset').onclick=reset
for(let k of ['q','market','ma',...opts])$(k).oninput=()=>draw()
// Factor research. Daily transfer files are aligned with the immutable row order.
const researchStore={},models=['三因子组合','中期动量','低波动','短期反转']
let scores=[],analytics={},sim=[],model=0,horizon=2,chartMode=0,rankPage=0,rankList=[],rankKey=-1,ascending=true,hoverIndex=-1
let study,diag
const mean=arr=>arr.length?arr.reduce((a,b)=>a+b,0)/arr.length:null
const signed=(x,n=2)=>x==null?'—':(x>0?'+':'')+x.toFixed(n)
const asPct=x=>x==null?'—':pct(x)
const rate=x=>x==null?'—':x.toFixed(1)+'%'
const marketName=()=>kind==='etf'?'ETF':'A 股'
const showSegments=(id,focus)=>[...$(id).children].forEach((b,i)=>{b.classList.toggle('active',focus===i);b.setAttribute('aria-pressed',String(i===focus))})
$('models').innerHTML=models.map((name,i)=>`<button onclick="changeModel(${i})">${name}</button>`).join('')
$('horizons').innerHTML=H.map((n,i)=>`<button onclick="testHorizon(${i})">T+${n}</button>`).join('')
$('length').onchange=drawLab
$('fee').onchange=()=>{study=simulate();drawCurve()}
function changeModel(i){
 model=i;rankPage=0;rankKey=-1;ascending=true;hoverIndex=-1;drawLab()
}
function testHorizon(i){horizon=i;drawDiagnosis()}
function chartTab(i){chartMode=i;drawCurve()}
function drawLab(){
 showSegments('models',model)
 study=simulate()
 drawCurve();drawDiagnosis();rankTable();drawScatter()
}
function simulate(chosen=model,fee=+$('fee').value){
 const end=days[idx],from=days[Math.max(0,idx+1-Number($('length').value))]
 // Start from cash each time the window changes. No terminal liquidation.
 const samples=sim.filter(r=>r.date<=end&&r.signal>=from)
 const path=[]
 let nav=1,bench=1,peak=1,bpeak=1,gross=1,drop=0,w=0,missing=0,traded=0
 for(let r of samples){
   let a=r.models[chosen],b=r.base,restart=!path.length||path.at(-1).date!==r.entry
   let t=restart?Number(a.n>0):a.trade,tb=restart?Number(b.n>0):b.trade
   let net=a.ret-t*fee/100,bnet=b.ret-tb*fee/100
   if(!path.length)path.push({date:r.entry,nav:1,bench:1,dd:0,bdd:0,edge:0})
   nav*=1+net/100;bench*=1+bnet/100;gross*=1+a.ret/100
   peak=Math.max(nav,peak);bpeak=Math.max(bench,bpeak)
   let dd=100*(nav/peak-1)
   drop=Math.min(drop,dd);if(net>0)w++
   missing+=a.missing;traded+=t
   path.push({date:r.date,entry:r.entry,signal:r.signal,dd,bdd:100*(bench/bpeak-1),nav,bench,edge:(nav-bench)*100,net,bnet,n:a.n,trade:t,baseTrade:tb,missing:a.missing,raw:a.ret})
 }
 const n=samples.length
 return {path,n,fee,from,end,net:n?(nav-1)*100:null,base:n?(bench-1)*100:null,edge:n?(nav-bench)*100:null,drop:n?drop:null,w:n?100*w/n:null,cost:n?(gross-nav)*100:null,traded:n?traded/n:null,missing}
}
function drawCurve(){
 const {path,n,fee,from,end,net,base,edge,drop,w,cost,traded,missing}=study
 showSegments('chartType',chartMode)
 $('kpis').innerHTML=[['组合净收益',asPct(net)],['等权基准',asPct(base)],['超额 · 百分点',signed(edge)],['最大回撤',asPct(drop)],['盈利日占比',rate(w)]].map(([k,v])=>`<div><small>${k}</small><b>${v}</b></div>`).join('')
 $('facts').innerHTML=[['单边成本',fee+' bp'],['建仓','次日收盘'],['日均交易额 / 净值',rate(traded==null?null:traded*100)],['成本拖累',cost==null?'—':cost.toFixed(2)+' pp'],['结算天数',n+' 天'],['缺价持仓',missing+' 次']].map(([k,v])=>`<div><small>${k}</small><b>${v}</b></div>`).join('')
 $('navSpan').textContent=n?`${path[0].date.slice(5)} — ${end.slice(5)} · ${n} 日`:''
 $('legends').innerHTML=chartMode===1?'<span><i class="dot mint"></i>组合 − 基准（百分点）</span>':`<span><i class="dot mint"></i>${models[model]}</span><span><i class="dot violet"></i>等权基准</span>`
 if(!n){$('navplot').innerHTML='<div class="nodata">至少需要 3 个连续交易日才能模拟延迟建仓</div>';return}
 const width=Math.max($('navplot').clientWidth-22,280),height=width>550?230:191
 const left=width<460?38:49,right=width<460?14:22,top=12,bottom=height-28
 const fields=[['nav','bench'],['edge'],['dd','bdd']][chartMode]
 const values=path.flatMap(r=>fields.map(k=>r[k]))
 const max=Math.max(...values),min=Math.min(...values),p=(max-min||0.02)*.07
 const lo=min-p,hi=max+p,anchor=[1,0,0][chartMode],x=i=>left+(width-right-left)*i/(path.length-1),y=v=>top+(hi-v)/(hi-lo)*(bottom-top)
 const number=v=>chartMode===0?v.toFixed(3):v.toFixed(1)+(chartMode===2?'%':'')
 const line=k=>path.map((r,i)=>(i?'L':'M')+x(i).toFixed(2)+' '+y(r[k]).toFixed(2)).join('')
 let markup=`<svg viewBox="0 0 ${width} ${height}" aria-label="组合与基准的${['净值','超额收益','回撤'][chartMode]}曲线" role="img"><defs><linearGradient id="sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#47e6c7" stop-opacity=".28"/><stop offset="100%" stop-color="#47e6c7" stop-opacity=".005"/></linearGradient></defs>`
 for(let i=0;i<=4;i++){
   let v=hi-(hi-lo)*i/4
   markup+=`<path d="M${left} ${y(v)} H${width-right}" stroke="#263746" stroke-dasharray="3 4"/><text x="${left-6}" y="${y(v)+4}" text-anchor="end" class="axis">${number(v)}</text>`
 }
 let ticks=Math.min(width<500?4:7,path.length)
 for(let j=0;j<ticks;j++){
  let i=Math.round((path.length-1)*j/(ticks-1))
  markup+=`<path d="M${x(i)} ${top}V${bottom}" stroke="#21313d" stroke-opacity=".65"/><text x="${x(i)}" y="${height-6}" text-anchor="middle" class="axis">${path[i].date.slice(5)}</text>`
 }
 markup+=`<path d="M${left} ${y(anchor)} H${width-right}" stroke="#6c8491" stroke-dasharray="3 6"/><path d="${line(fields[0])} L${width-right} ${bottom}H${left}Z" fill="url(#sea)"/>`
 for(let j=fields.length-1;j>=0;j--){
  let k=fields[j],c=j?'#aa9fff':'#60edd1'
  markup+=`<path d="${line(k)}" fill="none" stroke="${c}" stroke-width="${j?1.75:2.45}" stroke-linejoin="round"/><circle cx="${width-right}" cy="${y(path.at(-1)[k])}" r="4" stroke="#101720" stroke-width="1.5" fill="${c}"/>`
 }
 $('navplot').innerHTML=markup+`<g id="hair" visibility="hidden"></g></svg><div class="tipBox" id="curveTip" hidden></div>`
 let svg=$('navplot').querySelector('svg')
 svg.onpointermove=e=>{
  let rect=svg.getBoundingClientRect()
  let i=Math.max(0,Math.min(path.length-1,Math.round(((e.clientX-rect.left)*width/rect.width-left)*(path.length-1)/(width-right-left))))
  let row=path[i],pos=x(i)
  $('hair').innerHTML=`<path d="M${pos} ${top} V${bottom}" stroke="#88a0b4" stroke-dasharray="3 3"/><circle cx="${pos}" cy="${y(row[fields[0]])}" r="4" fill="#60edd1"/>`
  $('hair').setAttribute('visibility','visible')
  let tip=$('curveTip')
  tip.innerHTML=`<b>${row.date}</b><div>组合净值<span>${row.nav.toFixed(4)}</span></div><div>等权净值<span>${row.bench.toFixed(4)}</span></div><div>超额<span>${signed(row.edge)} pp</span></div><div>回撤<span>${pct(row.dd)}</span></div>${i?`<div>持仓<span>${row.n} 只</span></div>`:''}`
  tip.style.top='7px';tip.hidden=false
  tip.style.left=Math.max(3,Math.min(width-tip.offsetWidth+12,pos+(pos>width/2?-tip.offsetWidth+2:23)))+'px'
 }
 svg.onpointerleave=()=>{$('hair').setAttribute('visibility','hidden');$('curveTip').hidden=true}
}
function drawDiagnosis(){
 showSegments('horizons',horizon)
 const range=days.slice(Math.max(0,idx+1-Number($('length').value)),idx+1)
 // At a historical cutoff only include fully elapsed exchange sessions.
 const a=range.filter(d=>info[d].targets[horizon]&&info[d].targets[horizon]<=days[idx]).map(d=>({d,...analytics[d][model][horizon]}))
 const avg=key=>mean(a.map(r=>r[key]).filter(Number.isFinite))
 const q=[0,1,2,3,4].map(i=>mean(a.map(r=>r.q[i]).filter(Number.isFinite)))
 const ic=avg('ic'),daily=a.filter(r=>r.ic!==null),pos=daily.length?100*daily.filter(r=>r.ic>0).length/daily.length:null
 const excess=mean(a.filter(r=>r.mean!=null&&r.base!=null).map(r=>r.mean-r.base))
 const mx=Math.max(0,...q),mn=Math.min(0,...q),scale=100/(mx-mn||1),zero=-mn*scale
 diag={ic,pos,q,excess,a,win:avg('win'),top:avg('mean'),base:avg('base')}
 let html=`<div class="icbox">${[['平均 Rank IC',signed(ic,3)],['正 IC 占比',rate(pos)],['前 10% 胜率',rate(diag.win)]].map(([t,v])=>`<div><small>${t}</small><b>${v}</b></div>`).join('')}</div>`
 html+=`<div class="diagMid"><div class="sliceTitle">每日 Rank IC<span>${daily.length} 天　橙负 · 青正</span></div><div class="icstrip">${a.map(r=>`<i title="${r.d}  ${signed(r.ic,4)}" style="background:${r.ic==null?'#344454':r.ic>0?'#56e5cb':'#eb8c65'};opacity:${Math.min(1,.18+3.5*Math.abs(r.ic||0))}"></i>`).join('')}</div></div>`
 html+=`<div><div class="sliceTitle">分组平均涨跌<span>Q1 低分 → Q5 高分</span></div><div class="quantiles">${q.map((v,i)=>`<div><b>${asPct(v)}</b><div class="qbar" style="--zero:${zero}%"><i style="bottom:${v>=0?zero:zero+v*scale}%;height:${Math.abs(v)*scale}%;background:${i===4?'#53e1c6':'#6285bc'};opacity:${.55+.11*i}"></i></div><small>Q${i+1}</small></div>`).join('')}</div></div>`
 html+=`<div class="cap"><span>前 10% 超额　${signed(excess)} pp</span><span>按日等权 · 未扣费</span></div>`
 $('diagnosis').innerHTML=a.length?html:'<div class="nodata">截至所选日期，尚无到期样本</div>'
}
function rankOrder(k){
 ascending=k===rankKey?!ascending:k===-1
 rankKey=k;rankPage=0;rankTable()
}
function rankTable(){
 const q=$('lookup').value.trim().toLowerCase()
 const val=i=>rankKey===-1?scores[i][model+4]:rankKey===4?all[i][2]:scores[i][rankKey]
 const maxTop=Math.ceil(all.length/10)
 rankList=all.map((_,i)=>i).filter(i=>!q||all[i][0].toLowerCase().includes(q)).sort((i,j)=>(val(i)-val(j))*(ascending?1:-1)||scores[i][model+4]-scores[j][model+4])
 let pages=Math.max(1,Math.ceil(rankList.length/10))
 rankPage=Math.min(pages-1,Math.max(0,rankPage))
 let arrow=k=>k===rankKey?((ascending)?' ↑':' ↓'):''
 $('topN').textContent='前 10% · '+fmt(maxTop)+' 只'
 $('rankhead').innerHTML=`<tr><th><button class="flat" onclick="rankOrder(-1)">排名${arrow(-1)}</button></th><th>标的</th><th>30 日走势</th><th><button class="flat" onclick="rankOrder(4)">涨跌${arrow(4)}</button></th>${['组合','动量','低波','反转'].map((x,k)=>`<th><button class="flat" onclick="rankOrder(${k})">${x}${arrow(k)}</button></th>`).join('')}<th>自选</th></tr>`
 $('rankbody').innerHTML=rankList.slice(rankPage*10,rankPage*10+10).map(i=>{
 let r=all[i],v=scores[i],fav=stars.has(code(r))
 return `<tr onclick="detail(${i})" onmouseenter="highlight(${i})" onmouseleave="highlight(-1)"><td>${v[4+model]}</td><td><button class="plain" title="${name(r)}">${name(r)}</button><small>${esc(code(r).toUpperCase())}</small></td><td>${spark(r)}</td><td class="${color(r[2])}">${pct(r[2])}</td>${v.slice(0,4).map((n,k)=>`<td class="${k===model?'emph':''}">${n.toFixed(1)}<span class="sbar"><i style="width:${n}%"></i></span></td>`).join('')}<td><button class="flat fav ${fav?'star':''}" aria-label="切换自选" onclick="event.stopPropagation();toggleStar(${i});rankTable()">${fav?'★':'☆'}</button></td></tr>`
 }).join('')||'<tr><td colspan="9" style="text-align:center;padding:40px">当前目录中没有匹配的证券</td></tr>'
 $('rankpage').innerHTML=`${fmt(rankList.length)} 只 · ${rankPage+1} / ${pages}<button class="right" onclick="rankPage=0;rankTable()">首页</button><button ${rankPage?'':'disabled'} onclick="rankPage--;rankTable()">上一页</button><button ${rankPage+1<pages?'':'disabled'} onclick="rankPage++;rankTable()">下一页</button>`
}
$('lookup').oninput=()=>{rankPage=0;rankTable()}
function exportRank(){
 csv('因子排名',[['交易日','标的','模型','排名','收盘','日涨跌%','组合分','动量分','低波分','反转分','前10%'],...rankList.map(i=>[days[idx],all[i][0],models[model],scores[i][model+4],all[i][1],all[i][2],...scores[i].slice(0,4),scores[i][model+4]<=Math.ceil(all.length/10)?'是':'否'])])
}
function scorePanel(i){
 const r=scores[i],p=all[i][14].slice(-21)
 const ret=p.slice(1).map((v,j)=>v/p[j]-1),vol=Math.sqrt(ret.reduce((s,v)=>s+(v-mean(ret))**2,0)/19)
 const top=r[4+model]<=Math.ceil(all.length/10)
 return `<h3>${models[model]}　${marketName()} 第 ${r[4+model]} / ${all.length} ${top?'<em>前 10%</em>':''}</h3><div class="scoregrid">${models.map((s,k)=>`<div><small>${s}</small><b>${r[k].toFixed(2)}</b><i style="width:${r[k]}%"></i><small>第 ${r[k+4]} 名</small></div>`).join('')}</div><p>动量窗口涨跌 ${pct(100*(p[15]/p[0]-1))}　·　20 日波动率 ${(100*vol).toFixed(2)}% / 日　·　近 5 日涨跌 ${pct(100*(p[20]/p[15]-1))}。组合分为三个单因子得分的算术平均。</p>`
}
let scatterPoints=[],scatterImage
function highlight(i){
 const tip=$('hoverPoint'),c=$('scatter').querySelector('canvas'),ctx=c.getContext('2d')
 if(!scatterImage||hoverIndex===i)return
 hoverIndex=i;ctx.putImageData(scatterImage,0,0)
 if(i<0){tip.hidden=true;return}
 let [x,y]=scatterPoints[i]
 ctx.lineWidth=1.6;ctx.strokeStyle='#f8fcff';ctx.beginPath();ctx.arc(x,y,5,0,Math.PI*2);ctx.stroke()
 let s=scores[i]
 tip.innerHTML=`<b>${name(all[i])}</b>　#${s[model+4]}<br>动量 ${s[1].toFixed(1)}　反转 ${s[3].toFixed(1)}`
 tip.hidden=false
 tip.style.left=Math.max(1,Math.min(c.clientWidth-tip.offsetWidth-1,x<c.clientWidth/2?x+12:x-tip.offsetWidth-12))+'px'
 tip.style.top=(y<95?y+10:y-tip.offsetHeight-10)+'px'
}
function drawScatter(){
 let c=$('scatter').querySelector('canvas'),ctx=c.getContext('2d')
 const w=c.clientWidth,h=c.clientHeight,dpr=window.devicePixelRatio||1
 if(!w||!h)return
 c.width=w*dpr;c.height=h*dpr;ctx.scale(dpr,dpr)
 const x=v=>32+v*(w-46)/100,y=v=>h-23-v*(h-35)/100
 ctx.font='10px Consolas, monospace';ctx.fillStyle='#8ba0b5';ctx.textAlign='center'
 for(let n=0;n<=100;n+=25){
    ctx.strokeStyle=n===50?'#415266':'#233242';ctx.lineWidth=1
    ctx.beginPath();ctx.moveTo(x(n),12);ctx.lineTo(x(n),y(0));ctx.moveTo(x(0),y(n));ctx.lineTo(x(100),y(n));ctx.stroke()
    ctx.fillText(n,x(n),h-6);ctx.fillText(n,14,y(n)+3)
 }
 const limit=Math.ceil(scores.length/10)
 scatterPoints=scores.map(s=>[x(s[1]),y(s[3])])
 for(let top of [false,true]){
   ctx.fillStyle=top?'rgba(80,246,209,.87)':kind==='stock'?'rgba(145,139,244,.36)':'rgba(145,139,244,.68)'
   let radius=(top?1.85:1.12)*(kind==='stock'?1:1.25)
   scatterPoints.forEach(([a,b],i)=>{if((scores[i][4+model]<=limit)===top){ctx.beginPath();ctx.arc(a,b,radius,0,Math.PI*2);ctx.fill()}})
 }
 scatterImage=ctx.getImageData(0,0,c.width,c.height);hoverIndex=-1;$('hoverPoint').hidden=true
 function point(e){
   let found=-1,min=85
   scatterPoints.forEach(([a,b],i)=>{let ds=(a-e.offsetX)**2+(b-e.offsetY)**2;if(ds<min){min=ds;found=i}})
   return found
 }
 c.onpointermove=e=>highlight(point(e));c.onpointerleave=()=>highlight(-1);c.onclick=e=>{let i=point(e);if(i>=0)detail(i)}
}
function methods(){
 modal(`<h2>研究方法与复核</h2>
 <h3>01　当天收盘打分</h3><p>股票与 ETF 各自排序。中期动量取 T−20 至 T−5 的涨跌，跳过最近五根日线。低波动取近 20 个简单日收益的样本标准差的相反数。短期反转取最近 5 日涨跌的相反数。窗口按各标的有效交易记录，使用档案内精度为 0.001 元的前复权收盘。停牌可能导致跨越不同的自然日。</p>
 <p>单因子按当日全池从低到高换算成 0–100 分，数值相同取并列名次的平均。组合分取三项均值。同分按证券代码升序，前 10% 数量向上取整，得分和排名不使用后续收益。</p>
 <h3>02　组合表现如何模拟</h3><p>T 日收盘确定名单，T+1 收盘对仍在有效样本中的入选标的等权建仓，不递补，T+2 收盘结算一日收益。每日再平衡。基准使用信号日和建仓日均有数据的全池等权，采用同样的交易时点与费率。基准不是交易所指数。</p>
 <p>交易额按持仓权重与涨跌漂移后旧权重差的绝对值求和。初次建仓从全现金计费，换掉全部持仓计买卖两边，期末不强制卖出。1 bp 为成交额的 0.01%。净收益按日扣费后复利，超额为两条累计收益之差，单位为百分点（pp）。盈利日占比以组合日净收益大于零为准。最大回撤含初始净值。超额收益并不等同于绝对盈利。档案日期断开时跳过断点、重新建仓。</p>
 <h3>03　因子检验与组合模拟的区别</h3><p>因子检验从信号日收盘开始，按所选 T+n 计算，不扣费，仅使用截至所选交易日已结算的数据。Rank IC 是当日因子与后续收益的秩相关系数。Q1 到 Q5 按因子由低至高分五组，先在日内等权再对日期等权。胜率与超额均按日平均。不同持有期的观测可能重叠，不据此计算净值。</p>
 <h3>04　数据限制</h3><p>初始历史按当前可用证券补算，存在幸存者偏差。组合持仓缺价按当日零收益估值，未模拟停牌锁仓、涨跌停、冲击成本和申赎。信号分析排除缺价与未到期样本。短期样本不能证明策略可持续盈利。<a href="https://github.com/Elena0701/Yangyang-Stock/tree/main/Yangyang-Stock" target="_blank" rel="noopener">查看计算代码 ↗</a></p><button onclick="help()">查看传统信号规则</button>`)
}
function stress(){
 const fees=[0,5,10,20,30],matrix=models.map((_,m)=>fees.map(fee=>simulate(m,fee)))
 const activeIndex=fees.indexOf(study.fee)
 const values=matrix.map(row=>row[activeIndex])
 const base=values[0].base
 modal(`<h2>模型对照与成本压力测试</h2><p>${marketName()}　${study.from} — ${study.end}　·　${study.n} 个结算日。各模型采用相同的信号时点、前 10% 等权、延迟一日建仓。基准采用全池等权。</p>
 <h3>单边 ${study.fee} bp 下的表现</h3>
 <div class="scroll"><table class="stress"><thead><tr><th>模型</th><th>净收益</th><th>超额 pp</th><th>最大回撤</th><th>日均交易额 / 净值</th></tr></thead><tbody>${values.map((v,i)=>`<tr onclick="applyTest(${i},${study.fee})"><td>${models[i]}</td><td>${asPct(v.net)}</td><td class="${color(v.edge)}">${signed(v.edge)}</td><td>${asPct(v.drop)}</td><td>${rate(v.traded===null?null:v.traded*100)}</td></tr>`).join('')}</tbody></table></div>
 <h3>扣费后超额收益 · 百分点</h3>
 <div class="scroll"><table class="stress"><thead><tr><th>单边成本</th>${fees.map(f=>`<th>${f} bp</th>`).join('')}</tr></thead><tbody>${matrix.map((row,i)=>`<tr><td>${models[i]}</td>${row.map((v,j)=>`<td style="background:rgba(${v.edge>=0?'68,220,192':'241,128,112'},${Math.min(.48,Math.abs(v.edge)/35+.05)})"><button class="testCell" onclick="applyTest(${i},${fees[j]})">${signed(v.edge)}</button></td>`).join('')}</tr>`).join('')}</tbody></table></div><p>当前基准净收益 ${asPct(base)}。每一列同时调整模型和基准的单边费率。点击单元格，返回该场景的净值与回撤。颜色表示相对基准的方向，不代表绝对盈利。</p>
 <button id="costFile">↓ 导出全部场景</button>`)
 $('costFile').onclick=()=>csv('模型成本压力测试',[['模型','起始日','截止日','单边成本bp','净收益%','基准%','超额pp','最大回撤%','交易额/净值'],...matrix.flatMap((row,i)=>row.map(v=>[models[i],v.from,v.end,v.fee,v.net,v.base,v.edge,v.drop,v.traded]))])
}
function applyTest(i,f){$('fee').value=f;$('dlg').close();changeModel(i)}
function exportCurve(){
 csv('组合模拟',[['资产池','模型','信号日','建仓日','结算日','单边成本bp','持仓数','缺价数','成交额/净值','基准成交额/净值','毛收益%','净收益%','基准净收益%','组合净值','基准净值','超额pp','回撤%'],...study.path.slice(1).map(r=>[marketName(),models[model],r.signal,r.entry,r.date,study.fee,r.n,r.missing,r.trade,r.baseTrade,r.raw,r.net,r.bnet,r.nav,r.bench,r.edge,r.dd])])
}
$('brief').onclick=()=>{
 const {n,net,base,edge,drop,fee,cost,traded,end,from,missing}=study
 const {q,ic,pos,a,excess,win}=diag
 const dist=mean(a.filter(r=>r.q[4]!=null&&r.q[0]!=null).map(r=>r.q[4]-r.q[0]))
 let leaders=all.map((r,i)=>i).sort((i,j)=>scores[i][model+4]-scores[j][model+4]).slice(0,5)
 let old=chartMode;chartMode=0;drawCurve()
 let shape=$('navplot').querySelector('svg')?.outerHTML.replaceAll('sea','paperGradient').replace('id="hair"','id="paperHair"')||''
 chartMode=old;drawCurve()
 modal(`<article class="brief"><h2>${marketName()} · ${models[model]}　研究简报</h2><p>${from} — ${end}　｜　${n} 个结算日　｜　单边成本 ${fee} bp</p>
 <h3>前 10% 组合与等权基准</h3><p>${n?`次日收盘建仓后，组合累计净收益 ${asPct(net)}，等权基准 ${asPct(base)}，相差 ${signed(edge)} 个百分点。组合最大回撤 ${asPct(drop)}，日均买卖金额占净值 ${rate(traded*100)}，交易成本使累计收益减少 ${cost.toFixed(2)} 个百分点。`:'当前区间不够完成一次交易。'}</p>
 ${shape}<small>青色 · 组合　紫色 · 基准　/　区间起点净值 1.000</small>
 <h3>因子检验 · T+${H[horizon]}</h3><p>${a.length?`按 ${a.length} 个到期日等权，平均 Rank IC 为 ${signed(ic,3)}，正 IC 日占 ${rate(pos)}。最高分组较最低分组平均相差 ${signed(dist)} 个百分点。前 10% 的平均胜率为 ${rate(win)}，相对全池平均超额为 ${signed(excess)} 个百分点。`:'尚未到期。'}信号日收盘起算，未扣成本。</p>
 <h3>${end} 截面 · 模型前五</h3><table><thead><tr><th>标的</th><th>代码</th><th>组合</th><th>动量</th><th>低波</th><th>反转</th></tr></thead><tbody>${leaders.map(i=>`<tr><td>${name(all[i])}</td><td>${code(all[i])}</td>${scores[i].slice(0,4).map(v=>`<td>${v.toFixed(1)}</td>`).join('')}</tr>`).join('')}</tbody></table>
 <p>来源　新浪财经、搜狐证券 · 羊羊选股。${all.length} 只有效标的。区间内 ${days.filter(d=>d<=end&&d>=from&&info[d].replay).length} 日为历史补算，有幸存者偏差。持仓缺价 ${missing} 次按零收益估值。模拟不计冲击成本及停牌锁仓，不代表实际成交结果。</p>
 <div class="line"><button onclick="window.print()">打印 / 保存 PDF</button><button onclick="exportCurve()" ${n?'':'disabled'}>导出净值 CSV</button><button onclick="methods()">研究方法</button></div></article>`)
}
boot()
