// A scene without the app, as a picture or a film:
//   node tools/preview/render.mjs pond.png pond '{"from":8}'
//   node tools/preview/render.mjs sword.mp4 sword '{"from":5,"secs":6}'
// from, secs: seconds. w, h: the window in points. out: the file's size in pixels. composer: the prompt box
// (left, bottom, right, top, 0 to 1; the chat column is dimmed there). lead: seconds run before the first frame.
// Clicks and walks are in clips.js. Needs Chrome (CHROME=path) and ffmpeg (FFMPEG=path).
import {spawn,execFileSync} from 'child_process';import http from 'http';import fs from 'fs';import path from 'path'
const D=import.meta.dirname,FF=process.env.FFMPEG||'ffmpeg',[out,scene,j='{}']=process.argv.slice(2)
const o={from:0,secs:0,fps:30,w:1600,h:900,ratio:2,out:[1920,1080],composer:[0,0,0,0],clip:scene,lead:0,...JSON.parse(j)}
const src=process.env.SRC||path.join(D,'../../hooks')
const passes=execFileSync('node',['--no-warnings','--expose-internals',D+'/glsl.cjs',`${src}/${scene}.ts`],{maxBuffer:1e8}).toString()
const still=/png$/.test(out),n=still?1:Math.round(o.secs*o.fps)
const ff=spawn(FF,['-y','-loglevel','error','-f','image2pipe','-c:v','mjpeg','-framerate',o.fps,'-i','-','-vf',`scale=${o.out.join(':')}:flags=lanczos:in_range=pc:out_range=tv:out_color_matrix=bt709${still?'':',format=yuv420p'}`,...(still?['-frames:v','1','-update','1']:['-c:v','libx264','-crf','12','-preset','fast','-g','15','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-movflags','+faststart']),out],{stdio:['pipe','inherit','inherit']})
const html=`<!doctype html><canvas id=c></canvas><script>${fs.readFileSync(D+'/player.js')};${fs.readFileSync(D+'/clips.js')}
const o=${JSON.stringify(o)},data=${passes.replace(/<\//g,'<\\/')},n=${n};(async()=>{try{const P=new Player(c,data),k=CLIPS[o.clip]||{},f=o.fps
const go=i=>{const t=i/f,h=k.hands?k.hands(t):[];P.frame({time:o.from+t,dt:1/f,w:o.w,h:o.h,ratio:o.ratio,composer:o.composer,pointers:h,values:k.values?k.values(t):{}})}
for(let i=-Math.round(o.lead*f);i<0;i++)go(i)
for(let i=0;i<n;i++){go(i);const b=await new Promise(r=>c.toBlob(r,'image/jpeg',.97));await fetch('/f',{method:'POST',body:b})}
await fetch('/end',{method:'POST',body:'gl '+P.g.getError()})}catch(e){await fetch('/end',{method:'POST',body:'FAIL '+e.message.slice(0,1500)})}})()</script>`
let end;const done=new Promise(r=>end=r)
const s=http.createServer((q,r)=>{if(q.method==='GET'){r.setHeader('content-type','text/html');return r.end(q.url==='/'?html:'')}const a=[];q.on('data',d=>a.push(d)).on('end',()=>{const b=Buffer.concat(a);if(q.url==='/f'){if(ff.stdin.write(b))r.end();else ff.stdin.once('drain',()=>r.end())}else{r.end();end(b.toString())}})}).listen(0,'127.0.0.1')
await new Promise(r=>s.once('listening',r));const prof=fs.mkdtempSync(D+'/chr_')
const b=spawn(process.env.CHROME||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new','--user-data-dir='+prof,'--no-first-run','--use-angle=metal','--disable-background-timer-throttling',`http://127.0.0.1:${s.address().port}/`],{stdio:'ignore'})
const t0=Date.now(),res=await Promise.race([done,new Promise(r=>setTimeout(()=>r('TIMEOUT'),+process.env.MAX||400000))]);b.kill();ff.stdin.end();await new Promise(r=>ff.on('close',r))
console.log(path.basename(out),res,((Date.now()-t0)/1000).toFixed(1)+'s');await new Promise(r=>setTimeout(r,300));fs.rmSync(prof,{recursive:true,force:true,maxRetries:5});process.exit(/^gl 0/.test(res)?0:1)
