(()=>{
'use strict'
const form=$('filters'), f=form.elements, pageSize=100
let data=[], filtered=[], page=0, sort='abs', desc=true, view='table', region=null
const excluded=new Set()
const bounds=[
 ['a','A ★'],['b','B ★'],['delta','변화량 ★'],['abs','절대 변화량 ★'],
 ['bpm','BPM'],['plays','플레이 수'],['date','랭크 등록일']
]
const columns=[
 ['song','곡명'],['difficulty','난이도'],['a','A'],['b','B'],['delta','Δ ★'],
 ['abs','|Δ|'],['percent','변화율'],['rank','순위 변화'],['bpm','BPM'],['plays','플레이 수'],['date','등록일']
]
const signed=(v,n=2)=>v==null?'—':(v>0?'+':'')+v.toFixed(n)
const color=v=>v>0?'up':v<0?'down':''
const round=n=>Number(n.toFixed(10))
const rangeText=(a,b)=>t('{0} 이상 {1} 미만',a,b)
const shortName=r=>r.d.difficulty.replace('ExpertPlus','Ex+').replace('Expert','Ex')
function lookup(entries){
  const byId=new Map()
  let rank=0, previous
  for(const [i,e] of [...entries].sort((x,y)=>y.d.stars-x.d.stars).entries()){
    if(previous!==e.d.stars) rank=i+1
    previous=e.d.stars
    byId.set(e.d.leaderboardId,{...e,rank})
  }
  return byId
}
const selectors=[$('sourceA'),$('sourceB')], snapshots=new Map()
let historyIds=[], pair=['Default','PPv3'], changes=[]
function label(id){
  if(id==='Default') return id
  if(id==='PPv3') return 'PPv3 · Current'
  const [,date,time,frac,seq]=id.split('_')
  return (id.startsWith('Default_')?'Default · ':'PPv3 · ')+date.slice(0,4)+'-'+date.slice(4,6)+'-'+date.slice(6)+' '+time.match(/../g).join(':')+'.'+frac+' UTC'+(seq?' #'+Number(seq):'')+(isShared(id)?' · Shared':'')
}
function choose(a,b){
  pair=[a,b]
  selectors.forEach((el,i)=>el.value=pair[i])
  for(const id of snapshots.keys()) if(!pair.includes(id)) snapshots.delete(id)
  region=null
  refresh(true)
}
const isShared=id=>id.startsWith('Shared_')
function currentStamp(){
  const current=databases.get('PPv3')?.updatedAt
  if(!current)return
  const cutoff=current.replace(/[-:]/g,'').replace('T','_').replace('.','_').replace(/Z$/,'')
  return cutoff.padEnd(23,'0')
}
function previousId(){
  const cutoff=currentStamp()
  return historyIds.find(id=>!id.startsWith('Default_')&&stamp(id).slice(0,23)<cutoff)
}
function options(){
  const ids=['Default','PPv3',...historyIds.filter(id=>id.startsWith('Default_')||stamp(id)!==currentStamp()||pair.includes(id))]
  selectors.forEach((el,i)=>{
    el.replaceChildren(...ids.map(id=>new Option(label(id),id)))
    el.value=pair[i]
  })
  $('previous').disabled=!previousId()
  if(!pair.every(id=>ids.includes(id))) choose('Default','PPv3')
}
options()
selectors.forEach((el,i)=>el.onchange=()=>{
  if(el.value===pair[1-i]) choose(pair[1],pair[0])
  else choose(...selectors.map(s=>s.value))
})
$('swap').onclick=()=>choose(pair[1],pair[0])
$('baseline').onclick=()=>choose('Default','PPv3')
$('previous').onclick=()=>choose(previousId(),'PPv3')
const catalogs={history:[],shared:[],personal:[]}
const bundled=new Map()
const asStamp=utc=>timestamp(utc).replace(/[-:]/g,'').replace('T','_').replace(/(\d{7})$/,'_$1')
window.liteHistory=entries=>{
  const list=entries.map(({realm,updatedAt,payload})=>{
    const id=realm+'_'+asStamp(updatedAt)
    bundled.set(id,payload)
    return {id,key:id}
  })
  window.viewerHistory(list)
}
let sharedCurrent=''
const stamp=id=>id.slice(id.indexOf('_')+1)
window.viewerHistory=(entries,source='history')=>{
  catalogs[source]=entries.map(e=>typeof e==='string'?{id:e,key:e}:e)
  if(source==='shared'){
    const latest=entries.filter(e=>e.updatedAt).sort((a,b)=>timestamp(b.updatedAt).localeCompare(timestamp(a.updatedAt)))[0]
    sharedCurrent=latest?.id||''
    const current=databases.get('PPv3')
    if(latest&&(!current||current.source==='동기화 중'||timestamp(latest.updatedAt)>timestamp(current.updatedAt))&&current?.source!=='수동')
      loadLocal(latest.id,Date.now())
  }
  const seen=new Set(),ids=[]
  for(const {id,key} of [...catalogs.history,...catalogs.shared,...catalogs.personal].sort((a,b)=>stamp(b.id).localeCompare(stamp(a.id)))){
    if(seen.has(key))continue
    seen.add(key)
    ids.push(id)
  }
  if(ids.join()===historyIds.join()) return
  historyIds=ids
  options()
}
window.viewerSnapshot=(id,payload)=>{
  if(!pair.includes(id)&&id!==sharedCurrent)return
  try{
    const db=validate(unpack(payload))
    if(id===sharedCurrent&&db.realm==='PPv3')offer(db,'Shared')
    if(!pair.includes(id))return
    if(db.realm!=='PPv3'&&!bundled.has(id)) throw Error(t('PPv3 데이터가 아닙니다.'))
    snapshots.set(id,{...db,source:bundled.has(id)?'내장':isShared(id)?'Shared':'이력'})
    refresh(true)
  }catch(e){$('sources').textContent=t('이력 오류')+' · '+e.message}
}
function showChanges(){
  $('changeList').replaceChildren()
  if(!$('changes').open) return
  for(const [kind,{m,d}] of changes)
    $('changeList').append(node('div',t(kind)+' · '+m.songName+' · '+m.levelAuthorName+' · '+d.characteristic+' '+d.difficulty+' · '+d.stars+' ★'))
}
$('changes').ontoggle=showChanges
function refresh(reset=false){
  $('previous').disabled=!previousId()
  const dbs=pair.map(id=>databases.get(id)||(id.startsWith('Local_')?{...localCandidates.get('PPv3'),source:'자동'}:snapshots.get(id)))
  $('compareTitle').placeholder=pair.join('_vs_')
  if(dbs.includes(undefined)){
    $('sources').textContent=t('데이터 불러오는 중…')
    data=[]
    $('changes').hidden=true
    apply(true)
    for(const id of pair) if(bundled.has(id)&&!snapshots.has(id))return window.viewerSnapshot(id,bundled.get(id))
    for(const id of pair) if(historyIds.includes(id)&&!snapshots.has(id))
      loadLocal(id,Date.now(),()=>{if(pair.includes(id)) $('sources').textContent=t('이력을 열 수 없습니다. Downloader를 다시 실행하세요.')})
    return
  }
  const [old,current]=dbs.map(db=>lookup(db.entries))
  data=[]
  for(const [id,{m,d,rank,text}] of current){
    const prior=old.get(id)
    if(!prior) continue
    const a=prior.d.stars,b=d.stars,delta=round(b-a)
    data.push({m,d,id,text,a,b,delta,abs:Math.abs(delta),percent:a===0?null:delta/a*100,
      oldRank:prior.rank,newRank:rank,rank:prior.rank-rank,bpm:m.bpm,plays:d.plays,
      date:d.rankedAt&&!d.rankedAt.startsWith('1970-')?d.rankedAt.slice(0,10):null,
      song:m.songName,difficulty:names.indexOf(d.difficulty)})
  }
  changes=[]
  for(const [id,e] of current) if(!old.has(id)) changes.push(['신규',e])
  for(const [id,e] of old) if(!current.has(id)) changes.push(['삭제',e])
  $('changes').hidden=!changes.length
  $('changeCount').textContent=t('신규')+' '+number(current.size-data.length)+' · '+t('삭제')+' '+number(old.size-data.length)+' · '+t('난이도 보기')
  showChanges()
  $('sources').textContent=dbs.map((db,i)=>(i?'B':'A')+' · '+db.realm+' '+db.updatedAt.slice(0,19).replace('T',' ')+' UTC ('+t(db.source)+')').join('  /  ')+
    ' · '+t('공통')+' '+number(data.length)+' · '+t('신규')+' '+number(current.size-data.length)+' · '+t('삭제')+' '+number(old.size-data.length)
  apply(reset)
}
document.addEventListener('languagechange',()=>{if(databases.size)refresh()})
document.addEventListener('databasechange',()=>{
  const db=localCandidates.get('PPv3')
  const personal=[]
  if(db&&databases.get('PPv3')?.source==='Shared'){
    const id='Local_'+asStamp(db.updatedAt)
    personal.push({id,key:id})
  }
  window.viewerHistory(personal,'personal')
  options()
  refresh()
})
function workspace(compare){
  $('generator').hidden=compare
  $('compare').hidden=!compare
  $('generatorTab').setAttribute('aria-pressed',!compare)
  $('compareTab').setAttribute('aria-pressed',compare)
  $('status').hidden=compare
  if(compare) apply(false)
  window.scrollTo(0,0)
}
$('compareTab').onclick=()=>workspace(true)
$('generatorTab').onclick=()=>workspace(false)
for(const [key,label] of bounds){
  const pair=node('label')
  pair.append(node('span',label))
  for(const suffix of ['Min','Max']){
    const input=node('input')
    input.name=key+suffix
    input.type=key==='date'?'date':'number'
    if(key!=='date') input.step='any'
    input.placeholder=suffix==='Min'?'최소':'최대'
    input.setAttribute('aria-label',label+' '+input.placeholder)
    pair.append(input)
  }
  $('limits').append(pair)
}
for(const name of names){
  const label=node('label'),check=node('input')
  Object.assign(check,{type:'checkbox',name:'level',value:name,defaultChecked:true})
  label.append(check,' '+name.replace('Plus','+'))
  $('levels').append(label)
}
const mapper=node('input')
mapper.name='mapper'
mapper.placeholder='매퍼 검색'
mapper.setAttribute('aria-label','매퍼 검색')
$('levels').append(mapper)
$('more').onclick=()=>{
  $('extra').hidden=!$('extra').hidden
  $('more').setAttribute('aria-expanded',!$('extra').hidden)
}
function orderBy(key,reverse=false){
  desc=reverse?!desc:key!=='song'
  sort=key
  page=0
  sortRows()
  table()
}
for(const [key,title] of columns){
  const th=node('th')
  th.append(button(title,()=>orderBy(key,key===sort)))
  $('columns').append(th)
  $('order').add(new Option(key==='abs'?'절대 변화량':key==='delta'?'별점 변화량':title,key))
}
$('order').onchange=()=>orderBy($('order').value)
$('reverse').onclick=()=>orderBy(sort,true)
function sortRows(){
  filtered.sort((l,r)=>{
    const x=l[sort],y=r[sort]
    const diff=typeof x==='string'?x.localeCompare(y??''):x-y
    return (x==null||y==null?Number(x==null)-Number(y==null):desc?-diff:diff)||l.id-r.id
  })
}
function quickFilter(r,q){
  switch(q){
    case '':return true
    case 'buff':return r.delta>0
    case 'nerf':return r.delta<0
    case 'major':return r.abs>=2
    case 'stable':return r.abs<=0.1
    default:return r.a<Number(q)&&r.b>=Number(q)
  }
}
function apply(reset=true){
  if(reset){page=0;excluded.clear()}
  const q=f.q.value.trim().toLowerCase(), author=f.mapper.value.trim().toLowerCase()
  const levels=new Set(new FormData(form).getAll('level'))
  const limits=[],chips=[]
  for(const [key,title] of bounds){
    const values=['Min','Max'].map(s=>f[key+s].value)
    if(values.some(Boolean)){
      const [min,max]=values.map(v=>key==='date'||!v?v:Number(v))
      limits.push(r=>r[key]!=null&&(min===''||r[key]>=min)&&(max===''||r[key]<=max))
      chips.push(button(t(title)+' '+values.join(' ~ ')+' ×',()=>{f[key+'Min'].value=f[key+'Max'].value='';apply()}))
    }
  }
  if(author) chips.push(button(t('매퍼')+' '+author+' ×',()=>{f.mapper.value='';apply()}))
  if(levels.size!==names.length) chips.push(button([...levels].join(', ')+' ×',()=>{for(const c of f.level)c.checked=true;apply()}))
  if(region) chips.push(button(region.label()+' ×',()=>{region=null;apply()}))
  $('activeFilters').replaceChildren(...chips)
  const preset=f.quick.value
  filtered=data.filter(r=>levels.has(r.d.difficulty)&&r.text.includes(q)&&r.m.levelAuthorName.toLowerCase().includes(author)&&
    (!f.direction.value||Math.sign(r.delta)===Number(f.direction.value))&&limits.every(test=>test(r))&&quickFilter(r,preset))
  if(preset==='buff'||preset==='nerf'){
    filtered.sort((l,r)=>r.abs-l.abs||l.id-r.id)
    filtered=filtered.slice(0,100)
  }
  if(region) filtered=filtered.filter(region.test)
  sortRows()
  const n=filtered.length,up=filtered.filter(r=>r.delta>0).length,down=filtered.filter(r=>r.delta<0).length
  const avg=n?round(filtered.reduce((s,r)=>s+r.delta,0)/n):null
  const metrics=[['비교 난이도',number(n)],['상승',number(up),'up'],['하락',number(down),'down'],['변화 없음',number(n-up-down)],['평균 변화',n?signed(avg,3)+' ★':'—',color(avg)],['평균 절대 변화',n?(filtered.reduce((s,r)=>s+r.abs,0)/n).toFixed(3)+' ★':'—']]
  $('metrics').replaceChildren(...metrics.map(([key,value,cls])=>{
    const el=node('div')
    el.append(node('small',t(key)),node('b',value,cls))
    return el
  }))
  table()
  charts()
}
form.onsubmit=e=>e.preventDefault()
form.oninput=e=>{
  if(e.target===f.quick){
    const q=f.quick.value
    region=null
    if(q==='buff'||q==='nerf'){
      sort='delta'
      desc=q==='buff'
      f.direction.value=''
    }else{sort='abs';desc=true}
  }
  apply()
}
$('clearFilters').onclick=()=>{form.reset();region=null;sort='abs';desc=true;apply()}
function selection(){
  let n=0
  const hashes=new Set()
  for(const r of filtered) if(!excluded.has(r.id)){n++;hashes.add(r.m.hash)}
  $('chosen').textContent=t('{0}맵 · {1}개 난이도 선택',number(hashes.size),number(n))
  $('selectResults').disabled=!filtered.length
  $('selectResults').checked=!!n&&n===filtered.length
  $('selectResults').indeterminate=n>0&&n<filtered.length
  $('topCsv').disabled=$('csv').disabled=$('bplist').disabled=!n
}
$('selectResults').onchange=()=>{
  excluded.clear()
  if(!$('selectResults').checked) for(const r of filtered) excluded.add(r.id)
  table()
}
function table(){
  $('order').value=sort
  $('reverse').textContent=t(desc?'↓ 내림차순':'↑ 오름차순')
  $('columns').querySelectorAll('button').forEach((b,i)=>{
    const active=columns[i][0]===sort
    b.textContent=t(columns[i][1])+(active?(desc?' ↓':' ↑'):'')
    b.setAttribute('aria-pressed',active)
  })
  const pages=Math.max(1,Math.ceil(filtered.length/pageSize))
  page=Math.min(pages-1,Math.max(0,page))
  const start=page*pageSize
  const fragment=document.createDocumentFragment()
  for(const r of filtered.slice(start,start+pageSize)){
    const tr=node('tr'), check=node('input'),td=node('td')
    check.type='checkbox'
    check.checked=!excluded.has(r.id)
    check.setAttribute('aria-label',r.song+' '+r.d.difficulty)
    check.onchange=()=>{
      if(check.checked) excluded.delete(r.id)
      else excluded.add(r.id)
      selection()
    }
    tr.onclick=e=>{if(e.target!==check)check.click()}
    td.append(check)
    const title=node('td',r.song)
    title.append(node('small',r.m.songAuthorName+' · '+r.m.levelAuthorName))
    title.title=[r.song,r.m.songSubName,r.m.songAuthorName,r.m.levelAuthorName,r.m.key].filter(Boolean).join(' · ')
    const rank=node('td',signed(r.rank,0),color(r.rank))
    rank.title='#'+r.oldRank+' → #'+r.newRank
    const difficulty=node('td',shortName(r))
    difficulty.title=r.d.characteristic
    tr.append(td,title,difficulty,node('td',r.a.toFixed(2)),node('td',r.b.toFixed(2)),
      node('td',signed(r.delta),color(r.delta)),node('td',r.abs.toFixed(2)),
      node('td',r.percent==null?'—':signed(r.percent,1)+'%',color(r.delta)),rank,
      node('td',r.bpm),node('td',r.plays==null?'—':number(r.plays)),node('td',r.date||'—'))
    fragment.append(tr)
  }
  $('results').replaceChildren(fragment)
  $('pageInfo').textContent=filtered.length?(start+1)+'–'+number(Math.min(start+pageSize,filtered.length))+' / '+t('{0} 난이도',number(filtered.length)):t('조건에 맞는 난이도가 없습니다.')
  $('pageNo').textContent=(page+1)+' / '+pages
  $('prev').disabled=!page
  $('next').disabled=page===pages-1
  $('grid').scrollTop=0
  selection()
}
$('prev').onclick=()=>{page--;table()}
$('next').onclick=()=>{page++;table()}
function exportResults(csv,limit){
  const rows=filtered.filter(r=>!excluded.has(r.id)).slice(0,limit)
  const title=$('compareTitle').value.trim()||$('compareTitle').placeholder
  const file=title.replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').slice(0,140)
  if(csv){
    const escape=value=>{
      const s=typeof value==='string'&&/^\s*[=+\-@]/.test(value)?"'"+value:String(value??'')
      return '"'+s.replaceAll('"','""')+'"'
    }
    const header=['LeaderboardId','Key','Hash','Song','Artist','Mapper','Mode','Difficulty',...pair,'Delta','AbsoluteDelta','Percent',...pair.map(id=>id+'Rank'),'RankChange','BPM','Plays','RankedAt']
    const lines=rows.map(r=>[r.id,r.m.key,r.m.hash,r.song,r.m.songAuthorName,r.m.levelAuthorName,r.d.characteristic,r.d.difficulty,r.a,r.b,r.delta,r.abs,r.percent,r.oldRank,r.newRank,r.rank,r.bpm,r.plays,r.date?r.d.rankedAt:null])
    download((limit?pair.join('_vs_')+'_Top'+rows.length:file)+'.csv','\uFEFF'+[header,...lines].map(row=>row.map(escape).join(',')).join('\r\n'))
  }else{
    download(file+'.bplist',JSON.stringify({playlistTitle:title,playlistAuthor:fields.author.value,
      playlistDescription:pair.map(label).join(' → ')+' · '+rows.length+' difficulties',image:'',songs:group(rows)}))
  }
}
$('topCsv').onclick=()=>{
  if($('topN').reportValidity()) exportResults(true,$('topN').valueAsNumber)
}
$('csv').onclick=()=>exportResults(true)
$('bplist').onclick=()=>exportResults(false)

function setView(next){
  view=next
  for(const b of $('views').children) b.setAttribute('aria-pressed',b.dataset.view===view)
  $('visual').hidden=view==='table'
  $('plot').hidden=view!=='plot'
  $('heat').hidden=view!=='heat'
  charts()
}
for(const b of $('views').children) b.onclick=()=>setView(b.dataset.view)
function drill(label,test){
  const previous=region
  region=previous?{label:()=>previous.label()+' · '+label(),test:r=>previous.test(r)&&test(r)}:{label,test}
  setView('table')
  apply()
  $('filters').scrollIntoView({block:'start'})
}
function charts(){
  if(view==='plot'){histogram();scatter()}
  if(view==='heat') heatmap()
}
function histogram(){
  const bins=new Map()
  for(const r of filtered){
    const i=Math.floor(r.delta*4)
    bins.set(i,(bins.get(i)||0)+1)
  }
  const peak=Math.max(1,...bins.values())
  const lo=Math.min(-1,...bins.keys()),hi=Math.max(1,...bins.keys())
  const bars=[]
  for(let i=lo;i<=hi;i++){
    const count=bins.get(i)||0
    const label=()=>'Δ '+rangeText(i/4,(i+1)/4)
    const bar=button('',()=>drill(label,r=>Math.floor(r.delta*4)===i),color(i))
    bar.disabled=!count
    bar.title=label()+' · '+t('{0}개',count)
    bar.setAttribute('aria-label',bar.title)
    bar.style.height=Math.max(2,100*count/peak)+'%'
    if(i%4===0) bar.append(node('small',String(i/4)))
    bars.push(bar)
  }
  $('hist').replaceChildren(...bars)
}
function heatmap(){
  const step=Number($('interval').value)
  const size=1+Math.floor(filtered.reduce((n,r)=>Math.max(n,r.a,r.b),0)/step)
  const counts=new Map()
  let max=1
  const index=r=>Math.floor(r.a/step)*size+Math.floor(r.b/step)
  for(const r of filtered){
    const i=index(r),n=(counts.get(i)||0)+1
    counts.set(i,n)
    max=Math.max(n,max)
  }
  const matrix=node('table'),head=node('thead'),top=node('tr')
  matrix.style.minWidth=(size+1)*43+'px'
  top.append(node('th','★'))
  for(let j=0;j<size;j++) top.append(node('th',j*step))
  head.append(top)
  matrix.append(head)
  const body=node('tbody')
  for(let i=0;i<size;i++){
    const tr=node('tr')
    tr.append(node('th',i*step))
    for(let j=0;j<size;j++){
      const key=i*size+j, count=counts.get(key),td=node('td')
      if(count){
        const label=()=>'A '+rangeText(i*step,(i+1)*step)+' → B '+rangeText(j*step,(j+1)*step)
        const b=button(count,()=>drill(label,r=>Math.floor(r.a/step)===i&&Math.floor(r.b/step)===j))
        b.title=label()+' · '+t('{0}개',count)
        b.setAttribute('aria-label',b.title)
        b.style.background='rgba(137,106,246,'+(.14+.8*Math.sqrt(count/max))+')'
        td.append(b)
      }else td.textContent='·'
      tr.append(td)
    }
    body.append(tr)
  }
  matrix.append(body)
  $('matrix').replaceChildren(matrix)
}
$('interval').onchange=heatmap
const canvas=$('scatter'),tip=$('tip'),brush=$('brush')
let points=[],origin=null
const left=58, bottom=666, side=620
function scatter(){
  tip.hidden=brush.hidden=true
  origin=null
  const ctx=canvas.getContext('2d')
  ctx.clearRect(0,0,720,720)
  ctx.font='14px sans-serif'
  ctx.textAlign='center'
  ctx.fillStyle='#c9cce4'
  const max=Math.max(1,Math.ceil(filtered.reduce((n,r)=>Math.max(n,r.a,r.b),0)))
  function line(x,y,u,v,stroke){
    ctx.beginPath()
    ctx.strokeStyle=stroke
    ctx.moveTo(x,y)
    ctx.lineTo(u,v)
    ctx.stroke()
  }
  ctx.fillText('B ★',left,24)
  ctx.fillText('A ★',left+side/2,712)
  for(let i=0;i<=max;i+=Math.ceil(max/16)){
    const x=left+side*i/max,y=bottom-side*i/max
    line(x,bottom,x,bottom-side,'#303448')
    line(left,y,left+side,y,'#303448')
    ctx.fillText(i,x,bottom+20)
    ctx.fillText(i,left-20,y+4)
  }
  ctx.setLineDash([6,5])
  line(left,bottom,left+side,bottom-side,'#d9d9ed')
  ctx.setLineDash([])
  points=filtered.map(r=>{
    const x=left+side*r.a/max, y=bottom-side*r.b/max
    ctx.fillStyle=r.delta>0?'#79efce99':r.delta<0?'#ff92a999':'#ffffff'
    ctx.beginPath()
    ctx.arc(x,y,2.6,0,Math.PI*2)
    ctx.fill()
    return {x,y,r}
  })
}
function position(e){
  const rect=canvas.getBoundingClientRect()
  return {x:720*(e.clientX-rect.left)/rect.width,y:720*(e.clientY-rect.top)/rect.height}
}
canvas.onpointerdown=e=>{
  if(e.button!==0)return
  origin=position(e)
  canvas.setPointerCapture(e.pointerId)
  tip.hidden=true
}
canvas.onpointermove=e=>{
  const {x,y}=position(e)
  if(origin){
    brush.hidden=false
    Object.assign(brush.style,{left:Math.min(x,origin.x)/7.2+'%',top:Math.min(y,origin.y)/7.2+'%',
      width:Math.abs(x-origin.x)/7.2+'%',height:Math.abs(y-origin.y)/7.2+'%'})
    return
  }
  let closest=null,best=81
  for(const p of points){
    const dist=(p.x-x)**2+(p.y-y)**2
    if(dist<best){closest=p.r;best=dist}
  }
  tip.hidden=!closest
  if(closest){
    tip.textContent=closest.song+' · '+shortName(closest)+'\n'+closest.a+' → '+closest.b+' ★ ('+signed(closest.delta)+')'
    tip.style.left=Math.max(0,Math.min(canvas.clientWidth-tip.offsetWidth,x/720*canvas.clientWidth+10))+'px'
    tip.style.top=Math.max(0,y/720*canvas.clientHeight-tip.offsetHeight-10)+'px'
  }
}
canvas.onpointerleave=()=>tip.hidden=true
canvas.onpointercancel=()=>{origin=null;brush.hidden=true}
canvas.onpointerup=e=>{
  if(!origin) return
  const {x,y}=position(e),a=origin
  origin=null
  brush.hidden=true
  if(Math.abs(a.x-x)<3||Math.abs(a.y-y)<3) return
  const ids=new Set(points.filter(p=>p.x>=Math.min(x,a.x)&&p.x<=Math.max(x,a.x)&&
    p.y>=Math.min(y,a.y)&&p.y<=Math.max(y,a.y)).map(p=>p.r.id))
  drill(()=>t('산점도 선택 영역'),r=>ids.has(r.id))
}
})()
