import {chromium} from 'playwright-core'
import {readFileSync} from 'node:fs'
import {unzipSync,strFromU8} from 'fflate'
import assert from 'node:assert/strict'
const url=new URL('../dist/ScoreSaberToolkit.html',import.meta.url)
const browser=await chromium.launch({channel:'chrome',headless:true})
try{
 const p=await browser.newPage({locale:"ko-KR",offline:true,viewport:{width:1360,height:850}})
 p.setDefaultTimeout(5000)
 const errors=[]
 p.on('pageerror',e=>{console.error(e);errors.push(e)})
 await p.goto(url.href)
 await p.click('#generatorTab')
 await p.waitForSelector('.open')
 console.log(await p.locator('#stats').innerText())
 async function verifyDefaults(){
   assert.equal(await p.inputValue('[name=sort]'),'delta')
   assert(await p.isChecked('[value=single]'))
   assert(await p.isChecked('[value=PPv3]'))
   assert.equal(await p.inputValue('[name=lo]'),'7.00')
   assert.equal(await p.inputValue('[name=hi]'),'15.00')
   assert.equal(await p.locator('.open').count(),1)
 }
 await verifyDefaults()
 await p.waitForFunction(()=>document.querySelector('#sources').textContent.includes('공통'))
 const base=JSON.parse(readFileSync(new URL('Database/Default.json',url)))
 const pp=JSON.parse(readFileSync(new URL('Database/PPv3.json',url)))
 const byId=new Map(base.maps.flatMap(m=>m.difficulties.filter(d=>d.status==='RANKED').map(d=>[d.leaderboardId,d.stars])))
 const changes=new Map(pp.maps.flatMap(m=>m.difficulties.map(d=>[m.hash.toUpperCase()+d.characteristic+d.difficulty,byId.has(d.leaderboardId)?Number((d.stars-byId.get(d.leaderboardId)).toFixed(10)):-Infinity])))
 const playlist=JSON.parse(await download('#save'))
 const deltas=playlist.songs.map(m=>m.difficulties.map(d=>changes.get(m.hash+d.characteristic+d.name)))
 for(const values of [...deltas,deltas.map(ds=>ds[0])]){
   assert(!values.includes(undefined))
   assert.deepEqual(values,[...values].sort((a,b)=>b-a))
 }
 await p.selectOption('[name=sort]','low')
 await p.click('[value=increment]')
 await p.fill('[name=hi]','13.00')
 assert.equal(await p.locator('.open').count(),24)
 async function download(selector){
   const [dl]=await Promise.all([p.waitForEvent('download'),p.click(selector)])
   return readFileSync(await dl.path())
 }
 const files=unzipSync(await download('#save'))
 const db=pp
 const ratings=new Map(db.maps.flatMap(m=>m.difficulties.map(d=>[m.hash+d.characteristic+d.difficulty,d.stars])))
 function verifyOrder(list,direction){
   const groups=list.songs.map(m=>m.difficulties.map(d=>ratings.get(m.hash+d.characteristic+d.name)))
   for(const stars of [...groups,groups.map(g=>g[0])]){
     assert(stars.every(Number.isFinite))
     assert.deepEqual(stars,[...stars].sort((a,b)=>direction*(a-b)))
   }
 }
 assert.equal(await p.inputValue('[name=sort]'),'low')
 assert.equal(Object.keys(files).length,24)
 for(let i=0;i<24;i++){
   const a=7+i/4,b=a+.25
   const name='PPv3_'+a.toFixed(2)+'-'+b.toFixed(2)+'.bplist'
   const list=JSON.parse(strFromU8(files[name]))
   verifyOrder(list,1)
   const png=Buffer.from(list.image.split(',')[1],'base64')
   assert.equal(png.readUInt32BE(16),500)
   assert.equal(png.readUInt32BE(20),500)
   const expected=db.maps.flatMap(m=>m.difficulties.filter(d=>d.status==='RANKED'&&d.stars>=a&&d.stars<b&&d.characteristic==='Standard').map(d=>m.hash+d.difficulty))
   assert.deepEqual(list.songs.flatMap(m=>m.difficulties.map(d=>m.hash+d.name)).sort(),expected.sort())
 }
 console.log('24 intervals verified')
 await p.click('[value=single]')
 await p.selectOption('[name=sort]','high')
 verifyOrder(JSON.parse(await download('#save')),-1)
 await p.click('#settings [type=reset]')
 await verifyDefaults()
 await p.click('[value=single]')
 await p.click('[value=Default]')
 await p.fill('[name=query]','Xroniàl')
 await p.fill('[name=hi]','12.10')
 assert(await p.isDisabled('.download'))
 assert(await p.isDisabled('#save'))
 await p.check('[name=inclusive]')
 const song=JSON.parse(await download('#save')).songs[0]
 assert.equal(song.difficulties[0].name,'Expert')
 await p.click('[value=custom]')
 await p.click('#add')
 assert.equal(await p.locator('.open').count(),2)
 await p.fill('[name=query]','')
 await p.click('.open >> nth=0')
 await p.click('#close')
 await p.click('#presets')
 await p.fill('#content input','test')
 await p.click('#content button >> nth=0')
 await p.click('#close')
 await p.reload()
 await p.click('#generatorTab')
 await p.waitForSelector('.open')
 await p.click('#presets')
 await p.getByText('test',{exact:true}).click()
 assert.equal(await p.locator('.open').count(),2)
 await p.click('[value=PPv3]')
 await p.waitForFunction(()=>document.querySelector('#realmTag').textContent.includes('PPv3'))
 await p.click('[value=increment]')
 await p.fill('[name=hi]','8.10')
 assert.equal(await p.locator('.open').count(),5)
 await p.fill('[name=step]','0')
 assert(await p.isDisabled('#save'))
 assert.deepEqual(errors,[])
 console.log('single, custom, preset, delta sort, remainder, invalid step passed')
}finally{await browser.close()}
