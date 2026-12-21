const $=s=>document.getElementById(s),day=$('day'),esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;'),code=r=>r[0].slice(0,8),name=r=>esc(r[0].slice(9)),pct=n=>(n>0?'+':'')+n.toFixed(2)+'%',color=n=>n>0?'up':n<0?'down':'',labels=['全部样本','B1 巨量低吸','B2 超跌反转','砖型图转红','双重共振','放量突破','仅差一项'],rules=[['成交量处于 250 日前 5%','10 日阳线多于阴线','10 日阳量大于阴量','短期趋势线高于多空线','J < 13','DIF > 0','涨幅在 ±2% 内','振幅 ≤ 7%'],['昨日 J < 13','涨幅 > 3.96%','成交量大于昨日','当日 J < 55','昨日最高价 / 收盘价 < 1.2']],opts=['lo','hi','vol','j','amp'],bins=['<−5','−5~−2','−2~0','平盘','0~2','2~5','≥5'],bucket=n=>n< -5?0:n< -2?1:n<0?2:n===0?3:n<2?4:n<5?5:6
function flags(r){let a=r[12]===255,b=r[13]===31,x=!!r[11];return [true,a,b,x,(a||b)&&x,!!r[16],!a&&!b&&[255-r[12],31-r[13]].some(v=>v&&!(v&(v-1)))]}
let all=[],list=[],tab=0,sort=0,dir=-1,page=0,bin=-1,watch=false,stars=new Set(),picked=new Set(),size=20
try{stars=new Set(JSON.parse(localStorage.getItem('yy.stock.v1')||'[]'))}catch{}

const H=[1,3,5,10],strategies=labels.slice(1,6),fmt=n=>n.toLocaleString('en-US'),win=c=>c[1]?(100*c[2]/c[1]).toFixed(1)+'%':'—',avg=c=>c[1]?pct(c[3]/c[1]):'—'
let meta,kind='stock',days=[],info={},idx=0,mode=0,after=false,active=1,seq=0,stats=[],timeline=[],windowDays=[]
const total=(d,k,h)=>info[d].stats[k][h]
const current=()=>info[days[idx]],on=(id,v)=>$(id).classList.toggle('on',!!v)
const value=(k,d)=>$(k).value===''?d:+$(k).value
async function json(url){let res=await fetch(url,{cache:'no-cache'});if(!res.ok)throw Error(res.status);return res.json()}
async function boot(){
 try{
 meta=await json('./meta.json')
 $('time').innerText='盘后数据　'+meta.time+' CST'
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
 $('market').value='';$('market').options[3].hidden=k==='etf';$('q').value=''
 history.replaceState(null,'','#'+kind)
 await show(d&&info[d]?d:days.at(-1))
}
async function show(d){
 const ticket=++seq
 idx=days.indexOf(d);day.value=d
 $('prev').disabled=idx===0;$('next').disabled=idx===days.length-1
 $('save').disabled=true;$('notice').innerText='正在调取 '+d+' 交易日数据…';$('desk').hidden=true
 try{
 let data=await json('./'+kind+'/'+d+'.json?v='+encodeURIComponent(meta.time))
 if(ticket!==seq)return
 if(data.length!==current().n)throw Error('snapshot size mismatch')
 all=data;picked.clear();$('notice').innerText='';$('desk').hidden=false
 $('origin').innerText=current().replay?'历史补算':'收盘存档'
 $('coverage').innerText='有效 '+fmt(all.length)+' / 目录 '+fmt(current().total)
 summary();draw();charts()
 }catch(e){if(ticket===seq)failed(e)}
}
function step(n){show(days[Math.max(0,Math.min(days.length-1,idx+n))])}
day.onchange=()=>show(day.value)
function view(k){
 if(!meta)return
 mode=k;watch=k===2;after=k===1
 if(watch){tab=0;$('q').value=''}
 for(let [i,id] of ['scan','research','watch'].entries())$(id).classList.toggle('selected',i===k)
 $('researchPane').hidden=k!==1
 $('metric').value=k===1?'2':'-1'
 charts();columns(after)
}
function summary(){
 let ups=all.filter(r=>r[2]>0).length,dns=all.filter(r=>r[2]<0).length,flat=all.length-ups-dns,mean=all.reduce((a,r)=>a+r[2],0)/all.length
 $('ticker').innerHTML=[['有效标的',fmt(all.length),''],['等权涨跌',pct(mean),color(mean)],['上涨占比',(100*ups/all.length).toFixed(1)+'%',''],['上涨',fmt(ups),'up'],['下跌',fmt(dns),'down'],['平盘',fmt(flat),'']].map(a=>'<div><small>'+a[0]+'</small><b class="'+a[2]+'">'+a[1]+'</b></div>').join('')+'<div><small>涨跌分布　'+days[idx]+'</small><div class="meter">'+[ups,flat,dns].map(v=>'<i style="flex:'+v+'"></i>').join('')+'</div></div>'
}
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
 let x=c[3]/(c[1]||1),style=c[1]?'background:rgba('+(x>0?'228,71,95':'12,169,137')+','+(0.045+Math.min(.33,Math.abs(x)*.085))+')':''
 return '<td style="'+style+'" title="有效 '+c[1]+' / 信号 '+c[0]+'" onclick="inspectCell('+k+','+i+')"><span class="'+color(x)+'">'+avg(c)+'</span><small>'+win(c)+'</small></td>'}).join('')+'</tr>').join('')+'</tbody></table>'
 $('sample').innerText=windowDays[0]+' 至 '+windowDays.at(-1)+' · 点击数值查看样本与缺口'
 $('subtitle').innerText=strategies[active]+' · '+windowDays.length+' 个信号日'
 $('journal').innerHTML='<thead><tr><th>交易日</th><th>信号数</th>'+H.map(h=>'<th>T+'+h+' 涨幅 / 胜率 / 有效数</th>').join('')+'</tr></thead><tbody>'+windowDays.slice().reverse().map(d=>{
 let t=info[d].stats[active];return '<tr onclick="goDay('+days.indexOf(d)+')"><td>'+d+'</td><td>'+t[0][0]+'</td>'+t.map((c,i)=>'<td class="'+color(c[3])+'">'+(!c[0]?'—':!info[d].targets[i]?'未到期':!c[1]?'缺价':avg(c)+'<small>'+win(c)+' · '+c[1]+'</small>')+'</td>').join('')+'</tr>'}).join('')+'</tbody>'
 renderPlot()
}
function inspectCell(k,i){
 active=k;$('metric').value=i;charts()
 let c=stats[k][i],pending=windowDays.filter(d=>!info[d].targets[i]).reduce((a,d)=>a+total(d,k,i)[0],0)
 modal('<h2>'+strategies[k]+' · T+'+H[i]+'</h2><p>'+windowDays[0]+' 至 '+windowDays.at(-1)+' 入选的'+(kind==='stock'?'股票':'ETF')+'，按每次入选等权。</p><div class="returns">'+[['平均涨跌',avg(c)],['胜率',win(c)],['上涨 / 有效',c[2]+' / '+c[1]],['信号数',c[0]]].map(x=>'<div><small>'+x[0]+'</small><b>'+x[1]+'</b></div>').join('')+'</div><p>未到期 '+pending+' 次，目标日或基准价缺失 '+(c[0]-pending-c[1])+' 次。以上两类均未进入分母。平盘计入有效样本，不计胜。</p><button onclick="openResearch('+k+','+i+')">查看逐日回测 →</button>')
}
function openResearch(k,i){$('dlg').close();view(1);$('metric').value=i;signal(k+1);$('researchPane').scrollIntoView({behavior:'smooth'})}
function goDay(i){tab=active+1;after=true;show(days[i]).then(()=>$('screen').scrollIntoView({behavior:'smooth'}))}
function tip(i){
 let d=timeline[i],m=+$('metric').value,c=total(d,active,Math.max(0,m))
 $('tip').innerText=d+'　'+c[0]+' 次信号　'+(m<0?'':!info[d].targets[m]?'未到期':'均值 '+avg(c)+'　胜率 '+win(c)+'　n='+c[1])
}
function renderPlot(){
 let m=+$('metric').value
 timeline=days.slice(-60)
 if(idx<days.length-60)timeline=days.slice(Math.max(0,idx-59),idx+1)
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
window.onresize=()=>{if(timeline.length)renderPlot()}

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
function detail(i,n=60){let r=all[i];modal('<h2>'+name(r)+'　<small>'+esc(code(r))+'</small> '+tags(r)+'</h2><div class="line"><b>收盘 '+r[1]+'　<span class="'+color(r[2])+'">'+pct(r[2])+'</span></b><div>'+[10,30,60].map(x=>'<button class="'+(x===n?'on':'')+'" onclick="detail('+i+','+x+')">'+x+' 日</button>').join(' ')+'</div></div>'+forwardView(r)+plot([r],n)+'<div class="line pills"><b>昨 J '+r[4]+' → 今 J '+r[3]+'</b><b>MA20 '+r[15]+'</b><b>20 日涨跌 '+pct(r[9])+'</b><b>距 20 日最高收盘 '+pct(r[10])+'</b></div><p>砖型图首根转红　'+(r[11]?'已触发':'未触发')+'</p><div class="checks">'+rules.map((a,k)=>'<div><h3>'+labels[k+1]+'</h3>'+a.map((s,j)=>'<div>'+((r[12+k]>>(a.length-j-1))&1?'<span class="down">✓ 通过</span>':'<span class="up">× 未过</span>')+'　'+esc(s)+'</div>').join('')+'</div>').join('')+'</div>')}
$('compare').onclick=()=>{let rs=[...picked].map(i=>all[i]);modal('<h2>走势对比</h2>'+(rs.length?plot(rs)+'<div class="scroll"><table><tr><th>标的</th><th>5 日</th><th>20 日</th><th>量比</th><th>振幅</th></tr>'+rs.map(r=>'<tr><td>'+name(r)+'</td><td>'+pct(r[8])+'</td><td>'+pct(r[9])+'</td><td>'+r[7]+'</td><td>'+r[6]+'%</td></tr>').join('')+'</table></div><button onclick="picked.clear();draw(false);$(\'dlg\').close()">清空对比</button>':'请勾选表格最右侧的复选框，可跨页选择最多三只。'))}


function help(){modal('<h2>研究口径</h2><h3>交易日与数据池</h3><p>按沪市指数实际交易日排列。A 股排除 ST 和退市标记，ETF 使用沪深场内基金目录。逐只校验日期、价格、成交量及至少 250 根日线。股票和 ETF 分开统计，使用搜狐日线按昨收等比前复权。ETF 的收益是场内价格变化，可能受折溢价影响。</p><h3>信号判定</h3><p>B1 巨量低吸与 B2 超跌反转使用详情中的全部条件。J 使用 KDJ(9,3,3)。砖型图用 4 日 RSV 的 SMA4 加双重 SMA6 减 14，负值截零，从不升转为上升时触发。B1 或 B2 与转红同日出现计为双重共振。放量突破要求收盘超过前 20 日最高价，成交量至少为前 5 日均量的 1.5 倍。仅差一项是 B1、B2 均未命中，且一组只少一个条件，不单独计为策略。</p><h3>回测怎么读</h3><p>以交易日选择器为信号区间终点，统计至最新行情已到期的样本。T+n 涨跌幅为第 n 个市场交易日收盘价除以信号日收盘价减 1。每次入选等权，重复入选各算一次。胜率为正收益次数除以有效次数，平盘不计胜。未到期或目标日无报价不参与分母，点击矩阵可查看缺失数。回测使用整个资产类别，表格搜索、市场和条件筛选仅改变下方明细。</p><p>回算期采用当前目录与可用证券，有幸存者偏差。存档后保留当日信号，跟踪后续收益。历史收益不计费用、滑点和涨跌停成交约束，信号日收盘价不一定能成交。它衡量信号后价格变化，不能代表真实账户收益。</p>')}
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
boot()
