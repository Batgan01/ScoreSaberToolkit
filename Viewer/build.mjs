import {readFileSync,writeFileSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
process.chdir(import.meta.dirname)
const read=p=>readFileSync(p,'utf8')
const font='node_modules/@fontsource/inter/', zip='node_modules/fflate/'
const data=['Default','PPv3'].map(r=>JSON.parse(read('../dist/Database/'+r+'.json')))
const parts={
 css:read('style.css')+'\n'+read('compare.css'), script:'const english='+read('locales/en.json')+';\n'+read('i18n.js')+'\n;'+read('app.js')+'\n;'+read('compare.js')+'\n;bindLanguage()',
 compare:read('compare.html'),library:read(zip+'umd/index.js'),
 licenses:[font,zip].map(p=>read(p+'LICENSE')).join('\n'),
 badge:readFileSync('badge.png','base64'),font:readFileSync(font+'files/inter-latin-700-normal.woff2','base64'),
 data:gzipSync(JSON.stringify(data)).toString('base64')
}
writeFileSync('../dist/ScoreSaberToolkit.html',read('index.html').replace(/@@(\w+)@@/g,(_,k)=>parts[k]))
