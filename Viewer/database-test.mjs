import {chromium} from 'playwright-core'
import {copyFileSync,readFileSync,writeFileSync,mkdtempSync,mkdirSync,rmSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {pathToFileURL} from 'node:url'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'
process.chdir(import.meta.dirname)
const root=mkdtempSync(join(tmpdir(),'toolkit-db-'))+'/'
const browser=await chromium.launch({channel:'chrome'})
try{
  const html='ScoreSaberToolkit.html',exe='ScoreSaberDownloader.exe'
  const page=await browser.newPage({offline:true,locale:'en-US'})
  const errors=[]
  page.on('pageerror',e=>errors.push(e))
  page.setDefaultTimeout(7000)
  copyFileSync('../Lite/'+html,root+'Lite.html')
  await page.goto(pathToFileURL(root+'Lite.html').href)
  await page.waitForSelector('#results tr')
  assert.equal(await page.locator('#update').count(),0)
  assert.equal(await page.locator('#load,#files').count(),0)
  const ids=await page.locator('#sourceA option').evaluateAll(opts=>opts.slice(2).map(o=>o.value))
  for(const id of ids){
    await page.selectOption('#sourceA',id)
    await page.waitForSelector('#results tr')
    assert.match(await page.innerText('#sources'),/Built-in/)
  }
  console.log('Standalone Lite: '+ids.length+' historical versions')
  for(const file of [html,exe]) copyFileSync('../dist/'+file,root+file)
  mkdirSync(root+'Database')
  for(const file of ['Default.json','PPv3.json'])copyFileSync('../dist/Database/'+file,root+'Database/'+file)
  execFileSync(root+exe,[],{input:'0\n'})
  await page.goto(pathToFileURL(root+html).href)
  await page.waitForSelector('#results tr')
  assert.equal(await page.locator('#load,#files').count(),0)
  assert(await page.isVisible('#update'))
  assert.equal(await page.locator('#snapshot').textContent(),'')
  assert.deepEqual(errors,[])
}finally{
  await browser.close()
  rmSync(root,{recursive:true})
}
