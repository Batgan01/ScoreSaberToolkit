import {starTimeline} from './timeline.mjs'
import {preview} from './previews.mjs'
import {chromium} from 'playwright-core'
import {copyFileSync,readFileSync,writeFileSync,mkdtempSync,mkdirSync,rmSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {pathToFileURL} from 'node:url'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'
process.chdir(import.meta.dirname)
const example=preview({songName:'Example',songAuthorName:'Artist',levelAuthorName:'Mapper'},
  {leaderboardId:1,difficulty:'ExpertPlus',characteristic:'Standard'},
  {default:13.24,changes:[[0,13.57],[1,13.62],[2,13.82]]},'https://viewer.test/')
assert.equal(example.match(/property="og:description" content="([^"]*)"/)[1],
  '▲ 13.24 ★ → 13.82 ★  (+0.58)\nby Artist\nmapped by Mapper\nDifficulty History\n13.24 → 13.57 → 13.62 → 13.82')
// Unchanged values, new leaderboards, removal and re-entry.
const sample=(updatedAt,stars)=>({updatedAt,maps:[{difficulties:stars.map((value,i)=>({
  leaderboardId:i+1,stars:value,status:value==null?'UNRANKED':'RANKED'
}))}]})
const series=starTimeline(sample('default',[1]))
series.add(sample('a',[1]))
series.add(sample('b',[1,2]))
series.add(sample('c',[null,2]))
series.add(sample('d',[1.234,2]))
assert.deepEqual(series.result.entries[1],{default:1,changes:[[0,1],[2,null],[3,1.234]]})
assert.deepEqual(series.result.entries[2],{default:null,changes:[[1,2]]})
const root=mkdtempSync(join(tmpdir(),'toolkit-db-'))+'/'
const browser=await chromium.launch({channel:'chrome'})
try{
  const html='ScoreSaberToolkit.html',exe='ScoreSaberDownloader.exe'
  const page=await browser.newPage({offline:true,locale:'en-US'})
  const errors=[]
  page.on('pageerror',e=>errors.push(e))
  page.setDefaultTimeout(7000)
  const requests=[]
  await page.route('https://viewer.test/toolkit/**',route=>{
    const path=new URL(route.request().url()).pathname.slice('/toolkit/'.length)
    requests.push(path)
    return route.fulfill({path:'../docs/'+path})
  })
  await page.goto('https://viewer.test/toolkit/index.html')
  await page.waitForSelector('#results tr')
  assert.equal(await page.locator('#update').count(),0)
  assert.equal(await page.locator('#load,#files').count(),0)
  const ids=await page.locator('#sourceA option').evaluateAll(opts=>opts.slice(2).map(o=>o.value))
  assert.equal(ids.length,JSON.parse(readFileSync('../docs/Data/manifest.json')).history.length)
  assert.deepEqual(requests.filter(p=>p.endsWith('.gz')).sort(),['Data/Default.json.gz','Data/PPv3.json.gz'])
  let covers=0
  await page.route('https://cdn.scoresaber.com/**',route=>{
    covers++
    return route.fulfill({path:'badge.png'})
  })
  // Choose maps from this build so a new ranking cannot invalidate the test.
  const [first,other]=await page.evaluate(()=>{
    const timelineIds=new Set(databases.get('Default').entries.map(e=>e.d.leaderboardId))
    const candidates=databases.get('PPv3').maps.filter(m=>m.coverUrl&&m.difficulties.length>1&&
      m.difficulties.every(d=>d.status==='RANKED'&&timelineIds.has(d.leaderboardId)))
    return candidates.slice(0,2).map(m=>m.key)
  })
  await page.fill('#searchCompare',first)
  const title=page.locator('#results .songLink').first()
  await title.click()
  await page.waitForSelector('#starGraph svg')
  await page.waitForFunction(()=>document.querySelector('#art img')?.naturalWidth)
  const next=page.locator('#songLevels button[aria-pressed=false]').first()
  const expected=await next.locator('span').allTextContents()
  await next.click()
  await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{
    writeText:async url=>{window.copiedLink=url}
  }}))
  await page.click('#shareLevel')
  const shared=await page.evaluate(()=>window.copiedLink)
  assert.equal(page.url(),shared)
  const selected=await page.getAttribute('#scoreLink','href')
  const id=selected.split('/').pop()
  assert.equal(new URL(shared).pathname,'/toolkit/leaderboard/'+id+'.html')
  const card=readFileSync('../docs/leaderboard/'+id+'.html','utf8')
  assert.equal(shared,'https://viewer.test/toolkit/leaderboard/'+id+'.html')
  assert(card.includes('/leaderboard/'+id+'.html"'))
  assert(card.includes('property="og:title"'))
  assert(card.includes('name="twitter:card" content="summary"'))
  assert(card.includes('name="theme-color"'))
  assert(card.includes(expected[1]+' ★ → '+expected[2]+' ★'))
  assert(!card.includes('og:site_name'))
  assert(!card.includes('Default → PPv3'))
  const cover=await page.getAttribute('#art img','src')
  assert(card.includes('property="og:image" content="'+cover+'"'))
  const log=await page.locator('#starLog b').allTextContents()
  assert.equal(log.at(-1),expected[1]+' ★')
  assert.equal(log[0],expected[2]+' ★')
  await page.hover('#starGraph svg',{position:{x:38,y:40}})
  assert.match(await page.innerText('#starTip'),/Default/)
  const popup=page.locator('.starPopup text')
  assert(await popup.isHidden())
  assert((await page.locator('#starGraph svg').textContent()).includes(log[0]))
  if(log.length>1){
    assert.match(await page.innerText('#starLog'),/→/)
    await page.locator('#starGraph svg > circle').last().hover()
    assert(await popup.isHidden())
    assert.match(await page.innerText('#starTip'),/UTC/)
  }
  await page.evaluate(()=>renderStars(Array(40).fill('2026-12-01T00:00:00Z'),{
    default:10,changes:Array.from({length:40},(_,i)=>[i,11+i/10])
  }))
  const dots=page.locator('#starGraph svg > circle')
  await dots.nth(1).hover()
  assert(await popup.isVisible())
  assert.equal(await popup.textContent(),'11.00 ★')
  await dots.first().hover()
  assert(await popup.isHidden())
  await dots.nth(1).hover()
  await page.hover('#songTitle')
  assert(await popup.isHidden())
  await page.keyboard.press('Escape')
  assert(await page.isChecked('#results input'))
  await page.fill('#searchCompare',other)
  await title.click()
  await page.waitForFunction(()=>document.querySelector('#art img')?.naturalWidth)
  await page.waitForSelector('#starGraph svg')
  await page.click('#songClose')
  await page.fill('#searchCompare',first)
  await title.click()
  await page.waitForSelector('#starGraph svg')
  assert.equal(covers,2)
  await page.evaluate(async()=>{
    const link=document.querySelector('#results .songLink')
    for(let i=0;i<100;i++){
      document.querySelector('#songClose').click()
      link.click()
      await Promise.resolve()
    }
  })
  await page.waitForSelector('#starGraph svg')
  assert.equal(await page.locator('#starGraph svg').count(),1)
  assert.equal(covers,2)
  assert.equal(requests.filter(p=>p==='Data/History.json.gz').length,1)
  await page.click('#songClose')
  await page.click('#clearFilters')
  for(const id of ids){
    await page.selectOption('#sourceA',id)
    await page.waitForSelector('#results tr')
    assert.match(await page.innerText('#sources'),/History/)
  }
  assert.equal(requests.filter(p=>p.endsWith('.gz')).length,3+ids.length)
  await page.goto(shared+'?v=old')
  await page.waitForSelector('#songDetail[open] #starGraph svg')
  assert.equal(page.url(),shared)
  await page.reload()
  await page.waitForSelector('#songDetail[open] #starGraph svg')
  assert.equal(page.url(),shared)
  assert.equal(await page.getAttribute('#scoreLink','href'),selected)
  assert.deepEqual(await page.locator('#songLevels [aria-pressed=true] span').allTextContents(),expected)
  await page.click('#songClose')
  await page.waitForURL('https://viewer.test/toolkit/index.html')
  await page.goto('https://viewer.test/toolkit/index.html#leaderboard/'+id)
  await page.waitForURL(shared)
  await page.waitForSelector('#songDetail[open] #starGraph svg')
  console.log('External DB: '+ids.length+' historical versions')
  for(const file of [html,exe]) copyFileSync('../dist/'+file,root+file)
  mkdirSync(root+'Database')
  for(const file of ['Default.json','PPv3.json'])copyFileSync('../dist/Database/'+file,root+'Database/'+file)
  execFileSync(root+exe,[],{input:'0\n'})
  await page.goto(pathToFileURL(root+html).href)
  await page.waitForSelector('#results tr')
  assert.equal(await page.locator('#load,#files').count(),0)
  assert(await page.isVisible('#update'))
  assert.equal(await page.locator('#snapshot').count(),0)
  assert.deepEqual(errors,[])
}finally{
  await browser.close()
  rmSync(root,{recursive:true})
}
