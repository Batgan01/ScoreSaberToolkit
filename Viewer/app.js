'use strict'
const $=id=>document.getElementById(id), form=$('settings'), fields=form.elements
const node=(tag,text,cls)=>{
  const el=document.createElement(tag)
  if(text!=null) el.textContent=text
  if(cls) el.className=cls
  return el
}
function button(text,fn,cls){
  const b=node('button',text,cls)
  b.type='button'
  b.onclick=fn
  return b
}
const fmt=n=>(n/100).toFixed(2)
const number=n=>n.toLocaleString('en-US')
const names=['Easy','Normal','Hard','Expert','ExpertPlus']
const databases=new Map(), covers=new Map(), omitted=new Set()
let rows=[], ready=false, busy=false
for(const name of names){
  const label=node('label')
  const input=node('input')
  input.type='checkbox'
  input.name='diff'
  input.value=name
  input.defaultChecked=true
  label.append(input,' '+name.replace('Plus','+'))
  $('diffs').append(label)
}
for(const [key,label,type] of [['bpm','BPM','number'],['plays','플레이 수','number'],['date','랭크 등록일 (UTC)','date']]){
  const pair=node('div',null,'pair')
  for(const side of ['Min','Max']){
    const input=node('input')
    input.type=type
    input.name=key+side
    input.placeholder=side==='Min'?'최소':'최대'
    input.setAttribute('aria-label',label+' '+(side==='Min'?'최소':'최대'))
    if(type==='number'){input.min=0; input.step='any'}
    pair.append(input)
  }
  $('advanced').append(node('h3',label),pair)
}
function addRange(a='7.00',b='7.25'){
  const div=node('div',null,'flex')
  for(const val of [a,b]){
    const input=node('input')
    Object.assign(input,{type:'number',min:'0',step:'0.01',required:true,value:val})
    input.setAttribute('aria-label',t(div.children.length?'종료 별점':'시작 별점'))
    div.append(input)
  }
  div.append(button('×',()=>{div.remove(); render()}))
  $('ranges').append(div)
}
function validate(db){
  if(!db || db.schemaVersion!==1 || !['Default','PPv3'].includes(db.realm) ||
    db.realmId!==(db.realm==='Default'?1:2) || !Array.isArray(db.maps) ||
    !db.totalMaps || db.maps.length!==db.totalMaps || !Number.isFinite(Date.parse(db.updatedAt)))
    throw Error(t('DB 형식이 올바르지 않습니다.'))
  const ids=new Set()
  const entries=[]
  for(const m of db.maps){
    if(!/^[a-f0-9]{40}$/i.test(m.hash)||!m.key||typeof m.songName!=='string'||
      typeof m.levelAuthorName!=='string'||!Number.isFinite(m.bpm)||!Array.isArray(m.difficulties))
      throw Error(t('잘못된 맵 데이터'))
    const text=[m.songName,m.songSubName,m.songAuthorName,m.levelAuthorName,m.key].join(' ').toLowerCase()
    for(const d of m.difficulties){
      if(!Number.isFinite(d.stars)||!d.leaderboardId||ids.has(d.leaderboardId)||!d.characteristic||!d.status||!names.includes(d.difficulty))
        throw Error(t('잘못되거나 중복된 난이도 데이터'))
      ids.add(d.leaderboardId)
      if(d.status==='RANKED') entries.push({m,d,text})
    }
  }
  return {...db,entries}
}
function install(dbs,source){
  const checked=dbs.map(validate)
  for(const db of checked) databases.set(db.realm,{...db,source,
    byId:new Map(db.entries.map(e=>[e.d.leaderboardId,e]))})
  const modes=new Set([...databases.values()].flatMap(db=>db.entries.map(e=>e.d.characteristic)))
  const old=fields.characteristic.value
  fields.characteristic.replaceChildren(new Option(t('전체'),''),...[...modes].map(m=>new Option(m,m,m==='Standard',m==='Standard')))
  if(modes.has(old)||(!old&&fields.characteristic.dataset.initialized)) fields.characteristic.value=old
  fields.characteristic.dataset.initialized='1'
  render()
  document.dispatchEvent(new Event('databasechange'))
}
function cover(start){
  if(covers.has(start)) return covers.get(start)
  const canvas=node('canvas')
  canvas.width=canvas.height=500
  const c=canvas.getContext('2d')
  c.imageSmoothingEnabled=false
  c.drawImage($('badge'),0,0,500,500)
  c.textAlign='center'
  c.fillStyle='#231902'
  c.font='700 200px Inter,sans-serif'
  const label=String(start/100), m=c.measureText(label)
  // Use the same scale for every label, including two-digit star ranges.
  const ref=c.measureText('10.25')
  const scale=384/(ref.actualBoundingBoxLeft+ref.actualBoundingBoxRight)
  c.translate(250,250)
  c.scale(scale,scale)
  const x=(m.actualBoundingBoxLeft-m.actualBoundingBoxRight)/2
  const y=(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2
  c.lineWidth=2.6
  c.strokeStyle=c.fillStyle
  c.strokeText(label,x,y)
  c.fillText(label,x,y)
  const url=canvas.toDataURL('image/png')
  if(covers.size>=128) covers.delete(covers.keys().next().value)
  covers.set(start,url)
  return url
}
function customValues(){
  return [...$('ranges').children].map(row=>[...row.querySelectorAll('input')].map(i=>i.value))
}
function intervals(s){
  const units=x=>Math.round(Number(x)*100)
  const step=units(s.step)
  const out=[]
  const pairs=s.mode==='custom'?customValues():[[s.lo,s.hi]]
  if(!pairs.length) throw Error(t('구간을 추가하세요.'))
  for(const pair of pairs){
    const [lo,hi]=pair.map(units)
    if(!Number.isSafeInteger(hi)||lo>=hi) throw Error(t('종료 별점은 시작보다 커야 합니다.'))
    const increment=s.mode==='increment'?step:hi-lo
    if(!(increment>0)) throw Error(t('간격을 입력하세요.'))
    for(let a=lo;a<hi;a+=increment){
      const b=Math.min(a+increment,hi)
      out.push({a,b,last:!!s.inclusive && b===hi && (s.mode!=='custom'||pair===pairs.at(-1))})
      if(out.length>2000) throw Error(t('한 번에 2,000개까지 생성할 수 있습니다.'))
    }
  }
  return out
}
// An empty key sorts legacy records before every ISO timestamp.
function rankedTime(d){
  return d.rankedAt&&!d.rankedAt.startsWith('1970-')?d.rankedAt:''
}
function filterEntries(db,s){
  const diffs=new FormData(form).getAll('diff')
  const exclude=s.exclude.toLowerCase().split(',').map(x=>x.trim()).filter(Boolean)
  const match=(x,key)=> ((!s[key+'Min']&&!s[key+'Max']) || (x!=null &&
    (!s[key+'Min']||x>=Number(s[key+'Min'])) && (!s[key+'Max']||x<=Number(s[key+'Max']))))
  const results=db.entries.filter(({d,m,text})=>
    diffs.includes(d.difficulty)&&(!s.characteristic||s.characteristic===d.characteristic)&&
    text.includes(s.query.trim().toLowerCase())&&m.levelAuthorName.toLowerCase().includes(s.mapper.trim().toLowerCase())&&
    !exclude.some(k=>text.includes(k))&&match(m.bpm,'bpm')&&match(d.plays,'plays')&&
    (!s.dateMin||rankedTime(d).slice(0,10)>=s.dateMin)&&(!s.dateMax||rankedTime(d).slice(0,10)<=s.dateMax))
  const byStars=direction=>(a,b)=>
    direction*(a.d.stars-b.d.stars)||a.d.leaderboardId-b.d.leaderboardId
  return results.sort({
    high:byStars(-1),low:byStars(1),
    plays:(a,b)=>(b.d.plays??-1)-(a.d.plays??-1),bpm:(a,b)=>b.m.bpm-a.m.bpm,
    date:(a,b)=>rankedTime(b.d).localeCompare(rankedTime(a.d)),title:(a,b)=>a.m.songName.localeCompare(b.m.songName)
  }[s.sort])
}
function group(entries){
  const songs=new Map()
  for(const {m,d} of entries){
    const hash=m.hash.toUpperCase()
    if(!songs.has(hash)) songs.set(hash,{key:m.key,hash,songName:[m.songName,m.songSubName].filter(Boolean).join(' '),
      levelAuthorName:m.levelAuthorName,difficulties:[]})
    songs.get(hash).difficulties.push({characteristic:d.characteristic,name:d.difficulty})
  }
  return [...songs.values()]
}
function generate(s,db){
  const ranges=intervals(s), entries=filterEntries(db,s), used=new Set()
  return ranges.map(({a,b,last},i)=>{
    const matches=entries.filter(({d})=>d.stars>=a/100 && (last?d.stars<=b/100:d.stars<b/100))
    const songs=group(matches)
    const vars={realm:s.realm,min:fmt(a),max:fmt(b),step:s.mode==='increment'?fmt(Math.round(s.step*100)):fmt(b-a),
      index:String(i+1).padStart(2,'0'),maps:songs.length,diffs:matches.length,date:new Date().toISOString().slice(0,10)}
    const fill=value=>value.replace(/\{(\w+)\}/g,(key,n)=>Object.hasOwn(vars,n)?vars[n]:key).trim()
    const base=fill(s.filename).replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').slice(0,140).replace(/[. ]+$/,'')||'Playlist'
    let name=base, suffix=2
    while(used.has(name.toLowerCase())) name=base+'_'+suffix++
    used.add(name.toLowerCase())
    return {a,b,last,matches,songs,file:name+'.bplist',key:[s.realm,s.mode,i,a,b,last].join('/'),
      art:!!s.art,disabled:!!s.skip&&!songs.length,
      meta:{playlistTitle:fill(s.title)||name,playlistAuthor:s.author,playlistDescription:fill(s.description)}}
  })
}
function selected(){return rows.filter(r=>!r.disabled&&!omitted.has(r.key))}
function summary(){
  const chosen=selected()
  const maps=new Set(), diffs=new Set()
  for(const r of chosen) for(const {d,m} of r.matches){maps.add(m.hash);diffs.add(d.leaderboardId)}
  $('stats').replaceChildren(...[[chosen.length,'선택 구간'],[maps.size,'고유 맵'],[diffs.size,'난이도']].map(([n,label])=>{
    const span=node('span')
    span.append(node('b',number(n)),' '+t(label))
    return span
  }))
  const count=rows.filter(r=>!r.disabled).length
  $('all').checked=count>0&&chosen.length===count
  $('all').indeterminate=chosen.length>0&&chosen.length<count
  $('all').disabled=!count
  $('save').disabled=!chosen.length||busy
  $('save').textContent=fields.mode.value==='single'?t('↓  플레이리스트 저장'):t('↓  {0}개 ZIP 저장',chosen.length)
}
function show(title){
  $('heading').textContent=title
  $('content').replaceChildren()
  $('modal').showModal()
  $('modal').scrollTop=0
  return $('content')
}
$('close').onclick=()=>$('modal').close()
function inspect(r){
  const box=show(r.meta.playlistTitle+' · '+t('{0}맵',r.songs.length))
  for(const {m,d} of r.matches){
    const div=node('div')
    div.append(node('b',d.stars+' ★  '),songLink(m,d),' · '+d.characteristic+' '+d.difficulty,
      node('br'),node('small',m.songAuthorName+' / '+m.levelAuthorName+' · '+m.bpm+' BPM · '+m.key))
    box.append(div)
  }
}
const observer=new IntersectionObserver(items=>{
  for(const item of items) if(item.isIntersecting){
    item.target.src=cover(+item.target.dataset.start)
    observer.unobserve(item.target)
  }
})
function draw(){
  observer.disconnect()
  $('list').replaceChildren()
  $('chart').replaceChildren()
  const max=Math.max(1,...rows.map(r=>r.matches.length))
  for(const r of rows){
    const label=fmt(r.a)+' – '+fmt(r.b)+' '+t(r.last?'이하':'미만')
    const row=node('div',null,'row')
    const check=node('input')
    check.type='checkbox'
    check.checked=!r.disabled&&!omitted.has(r.key)
    check.disabled=r.disabled
    check.setAttribute('aria-label',label)
    const bar=button('',()=>inspect(r))
    bar.title=label+' · '+t('{0} 난이도',r.matches.length)
    bar.style.height=Math.max(4,r.matches.length/max*100)+'%'
    $('chart').append(bar)
    function highlight(){
      for(const el of [row,bar]) el.classList.toggle('off',!check.checked)
    }
    highlight()
    check.onchange=()=>{
      if(check.checked) omitted.delete(r.key)
      else omitted.add(r.key)
      highlight()
      summary()
    }
    const thumb=node('span','—')
    if(r.art){
      const img=node('img')
      img.alt=String(r.a/100)
      img.dataset.start=r.a
      img.height=44
      observer.observe(img)
      thumb.replaceChildren(img)
    }
    const open=button('',()=>inspect(r),'open')
    open.append(node('strong',fmt(r.a)+' – '+fmt(r.b)+' ★'),node('small',r.file))
    open.title=label
    const dl=button('↓',()=>save([r],false),'download')
    dl.title=r.file
    dl.disabled=r.disabled
    row.append(check,thumb,open,node('span',r.songs.length),node('span',r.matches.length),dl)
    $('list').append(row)
  }
  summary()
}
function render(){
  if(!ready) return
  const mode=fields.mode.value
  $('manual').hidden=mode!=='custom'
  $('bounds').hidden=mode==='custom'
  $('steps').hidden=mode!=='increment'
  for(const el of form.querySelectorAll('input')) el.disabled=!!el.closest('#settings [hidden]')
  for(const btn of form.querySelectorAll('[data-step]')) btn.classList.toggle('active',+btn.dataset.step===+fields.step.value)
  const s=Object.fromEntries(new FormData(form)),db=databases.get(s.realm)
  if(!db){
    rows=[]
    draw()
    $('status').textContent=t('DB가 없습니다. Downloader를 실행하세요.')
    return
  }
  $('status').textContent=t(db.source)+' · '+s.realm+' · '+t('{0} 맵',number(db.totalMaps))+' · '+db.updatedAt.slice(0,16).replace('T',' ')+' UTC'
  $('realmTag').textContent=s.realm+'  /  Ranked'
  rows=[]
  try{
    if(!form.checkValidity()) throw Error(t('필수 입력값과 숫자 범위를 확인하세요. 별점은 소수 둘째 자리까지 입력합니다.'))
    rows=generate(s,db)
    draw()
  }catch(err){
    draw()
    $('list').append(node('p',err.message,'error'))
  }
}
$('all').onchange=()=>{
  for(const r of rows) if($('all').checked) omitted.delete(r.key);else omitted.add(r.key)
  draw()
}
form.oninput=render
form.onsubmit=e=>e.preventDefault()
form.onreset=()=>setTimeout(()=>{omitted.clear();$('ranges').replaceChildren();addRange();render()},0)
for(const btn of form.querySelectorAll('[data-step]')) btn.onclick=()=>{fields.step.value=Number(btn.dataset.step).toFixed(2);render()}
$('add').onclick=()=>{
  const prev=customValues().at(-1)
  if(prev) addRange(prev[1],(2*Number(prev[1])-Number(prev[0])).toFixed(2))
  else addRange()
  render()
}
function download(file,data){
  const a=node('a')
  a.href=URL.createObjectURL(new Blob([data],{type:'application/octet-stream'}))
  a.download=file
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
async function save(chosen,zip){
  if(busy||!chosen.length) return
  busy=true
  const archive=fields.realm.value+'_'+fmt(chosen[0].a)+'-'+fmt(chosen.at(-1).b)+
    (fields.mode.value==='increment'?'_Step'+Number(fields.step.value).toFixed(2):'')+'.zip'
  $('save').disabled=true
  try{
    const files=Object.create(null)
    for(const [i,r] of chosen.entries()){
      $('hint').textContent=t('파일 생성 중 {0} / {1}',i+1,chosen.length)
      files[r.file]=fflate.strToU8(JSON.stringify({...r.meta,image:r.art?cover(r.a):'',songs:r.songs}))
      if(i%8===7) await new Promise(resolve=>setTimeout(resolve,0))
    }
    if(zip) download(archive,fflate.zipSync(files,{level:1}))
    else download(chosen[0].file,files[chosen[0].file])
    $('hint').textContent=t('{0}개 파일 생성 완료',chosen.length)
  }catch(err){alert(err.message)}
  finally{busy=false;summary()}
}
$('save').onclick=()=>save(selected(),fields.mode.value!=='single')
$('presets').onclick=()=>{
  const box=show(t('설정 프리셋'))
  const key='ss-playlist-v1'
  try{
    const presets=new Map(JSON.parse(localStorage.getItem(key)||'[]'))
    const commit=()=>{try{localStorage.setItem(key,JSON.stringify([...presets]));refresh()}catch{alert(t('저장 공간을 확인하세요.'))}}
    function refresh(){
      box.replaceChildren()
      const title=node('input')
      title.placeholder=t('프리셋 이름')
      box.append(title,button(t('현재 설정 저장'),()=>{
        const name=title.value.trim()
        if(!name||!form.reportValidity()||(presets.has(name)&&!confirm(t('기존 설정을 교체할까요?'))))return
        presets.set(name,{values:[...new FormData(form)],ranges:customValues()})
        commit()
      }))
      for(const [name,p] of presets){
        const div=node('div',null,'flex')
        div.append(button(name,()=>{
          const values=new Map(p.values)
          if(values.get('sort')==='delta') values.set('sort','low')
          for(const el of form.elements){
            if(!el.name) continue
            if(['checkbox','radio'].includes(el.type)) el.checked=p.values.some(([k,v])=>k===el.name&&v===el.value)
            else if(values.has(el.name)) el.value=values.get(el.name)
          }
          $('ranges').replaceChildren()
          for(const pair of p.ranges) addRange(...pair)
          omitted.clear()
          $('modal').close()
          render()
        }),button(t('프리셋 삭제'),()=>{if(confirm(t('프리셋을 삭제할까요?'))){presets.delete(name);commit()}}))
        box.append(div)
      }
    }
    refresh()
  }catch{box.textContent=t('이 브라우저에서는 로컬 저장소를 사용할 수 없습니다.')}
}
function unpack(base64){
  const bytes=Uint8Array.from(atob(base64),x=>x.charCodeAt(0))
  return JSON.parse(fflate.strFromU8(fflate.gunzipSync(bytes)))
}
const webViewer=!$('update')
// Detail URLs live one directory deeper than the viewer and its data.
const viewerUrl=new URL(location.href)
viewerUrl.hash=''
async function webDatabase(id,version=id){
  if(!/^(Default|PPv3(_\d{8}_\d{6}_\d{7}(_\d+)?)?)$/.test(id)) throw Error(id)
  const db=await webJson(id,version)
  if(db.realm!==id.split('_')[0]||version!==id&&db.updatedAt!==version) throw Error(id+' DB mismatch')
  return db
}
async function webJson(id,version){
  const res=await fetch(new URL('./Data/'+id+'.json.gz?v='+encodeURIComponent(version),viewerUrl))
  if(!res.ok) throw Error(id+' HTTP '+res.status)
  const bytes=new Uint8Array(await res.arrayBuffer())
  return JSON.parse(fflate.strFromU8(bytes[0]===31?fflate.gunzipSync(bytes):bytes))
}
const timestamp=utc=>utc.slice(0,19)+utc.slice(19).replace(/[.Z]/g,'').padEnd(7,'0')
const versions=new Map(), pending=new Set()
function loadLocal(file,nonce,onError){
  if(pending.has(file)) return
  pending.add(file)
  const script=node('script')
  script.src='./PlaylistData/'+file+'.js?v='+nonce
  script.onload=()=>{pending.delete(file);script.remove()}
  script.onerror=()=>{script.onload();onError?.()}
  document.head.append(script)
}
window.playlistVersion=(id,version)=>{
  if(versions.get(id)!==version) loadLocal(id,version)
}
window.playlistData=(id,version,payload)=>{
  if(busy||$('modal').open)return
  try{
    const db=unpack(payload)
    if(db.realm!==id)throw Error(t('Realm 불일치'))
    install([db],'자동')
    versions.set(id,version)
  }catch(e){$('hint').textContent=id+' '+t('동기화 실패')+' · '+e.message}
}
function sync(){
  if(webViewer||document.hidden||busy||$('modal').open) return
  for(const file of ['history','Default.version','PPv3.version'])
    loadLocal(file,Date.now())
}
let started=0, acknowledged=false, polling, hideNotice
let noticeMessage
function displayNotice(){
  const state=noticeMessage
  $('notice').textContent=['Default','PPv3'].includes(state)?state+' '+t('갱신 중…'):t(state)
}
function notice(message,finish=false){
  clearTimeout(hideNotice)
  $('notice').hidden=false
  noticeMessage=message
  displayNotice()
  if(finish){
    started=0
    clearInterval(polling)
    $('update').disabled=false
    hideNotice=setTimeout(()=>$('notice').hidden=true,10000)
  }
}
window.playlistUpdate=(time,state)=>{
  if(!started||time<started) return
  acknowledged=true
  if(['starting','Default','PPv3'].includes(state)){
    notice(state==='starting'?'Downloader 시작 중…':state)
    return
  }
  sync()
  notice(({built:'DB 갱신 및 Pages 빌드 완료',buildFailed:'DB 저장 완료 · 빌드 실패 · downloader.log를 확인하세요.',
    done:'Default와 PPv3 갱신 완료',failed:'갱신 오류 · downloader.log를 확인하세요.',
    cancelled:'갱신을 취소했습니다.',busy:'이미 갱신 중입니다.'})[state]||'상태 확인 실패',true)
}
if(!webViewer) $('update').onclick=()=>{
  started=Date.now()
  acknowledged=false
  $('update').disabled=true
  notice('브라우저에서 Downloader 열기를 허용하세요. Default와 PPv3를 갱신합니다.')
  polling=setInterval(()=>{
    if(Date.now()-started>(acknowledged?600000:30000)){
      notice(acknowledged?'Downloader 진행 상태를 확인하세요.':'실행을 확인하지 못했습니다. RegisterDownloader.cmd로 연결을 확인하세요.',true)
    }else loadLocal('update',Date.now())
  },1000)
  location.href='scoresaber-manager://update-all/'
}
document.addEventListener('languagechange',()=>{
  if(noticeMessage) displayNotice()
  if(!ready||!databases.size)return
  fields.characteristic.options[0].text=t('전체')
  for(const row of $('ranges').children)
    for(const [i,input] of [...row.querySelectorAll('input')].entries())
      input.setAttribute('aria-label',t(i?'종료 별점':'시작 별점'))
  render()
})
async function init(){
  addRange()
  await Promise.all([document.fonts.load('700 200px Inter','10.25'),$('badge').decode()])
  ready=true
  if(webViewer){
    const response=await fetch('./Data/manifest.json',{cache:'no-cache'})
    if(!response.ok) throw Error('manifest HTTP '+response.status)
    const {current,history,timeline}=await response.json()
    timelineVersion=timeline
    install(await Promise.all(['Default','PPv3'].map(id=>webDatabase(id,current[id]))),'웹')
    window.viewerHistory(history)
    openSharedLevel()
    window.addEventListener('hashchange',openSharedLevel)
    return
  }
  $('sources').textContent=t('DB가 없습니다. Downloader를 실행하세요.')
  render()
  $('update').disabled=false
  sync()
  setInterval(sync,5000)
  document.addEventListener('visibilitychange',sync)
  window.addEventListener('focus',sync)
}
init().catch(err=>{$('list').textContent=err.message})
