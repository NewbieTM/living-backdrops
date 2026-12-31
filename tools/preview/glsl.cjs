// node --expose-internals glsl.cjs scene.ts -> JSON list of passes in GLSL (stdout)
const fs=require('fs'),{stripTypeScriptTypes}=require('module'),ac=require('internal/deps/acorn/acorn/dist/acorn')
const src=process.argv[2]
const ts=fs.readFileSync(src,'utf8').replace(', type Buffer','')
const vecParams={};for(const m of ts.matchAll(/const (\w+) = \(([^)]*)\) =>/g))vecParams[m[1]]=m[2].split(',').map(s=>/vec4/.test(s)?'vec4':/vec3/.test(s)?'vec3':/vec2/.test(s)?'vec2':'float')
const ast=ac.parse(stripTypeScriptTypes(ts),{ecmaVersion:2022,sourceType:'module'})
const B={vec2:'vec2',vec3:'vec3',vec4:'vec4'},scal='abs sign floor fract sqrt sin cos exp atan min max mix clamp smoothstep step pow mod'.split(' ')
const fnT={},gl={},tabs={},bufs={},vals={},passes=[];let code='',order=[]
const n=v=>{if(typeof v==='boolean')return String(v);const s=String(v);return /[.e]/.test(s)?s:s+'.'}
let sc,ret;const look=k=>{for(let s=sc;s;s=s.up)if(k in s.v)return s.v[k];return gl[k]}
const HAND={where:'vec4',info:'vec4',at:'vec2',was:'vec2',age:'float',down:'float',over:'float',gone:'float'}
const ex=e=>{switch(e.type){
 case'Literal':return[n(e.value),typeof e.value==='boolean'?'bool':'float']
 case'Identifier':if(e.name==='time'||e.name==='dt')return[e.name,'float'];return['u_'+e.name,look(e.name)||(()=>{throw Error('? '+e.name+' '+e.start)})()]
 case'UnaryExpression':{const a=ex(e.argument);return[`(${e.operator}${a[0]})`,a[1]]}
 case'BinaryExpression':{const a=ex(e.left),b=ex(e.right),c=/[<>=]/.test(e.operator);return[`(${a[0]} ${e.operator==='==='?'==':e.operator==='!=='?'!=':e.operator} ${b[0]})`,c?'bool':a[1]==='float'?b[1]:a[1]]}
 case'LogicalExpression':return[`(${ex(e.left)[0]} ${e.operator} ${ex(e.right)[0]})`,'bool']
 case'ConditionalExpression':{const a=ex(e.consequent);return[`(${ex(e.test)[0]} ? ${a[0]} : ${ex(e.alternate)[0]})`,a[1]]}
 case'MemberExpression':{const o=e.object.name,p=e.property.name
  if(o==='size'||o==='composer')return[o+'.'+p,'float']
  if(o==='p'&&['point','cell','uv'].includes(p))return['p_'+p,'vec2'];if(o==='p'&&p==='px')return['p_px','float']
  if(o&&vals[o])return['v_'+p,'float']
  if(o&&look(o)==='hand')return[`h_${p}`,HAND[p]]
  return[ex(e.object)[0]+'.'+p,'float']}
 case'CallExpression':{const c=e.callee,A=e.arguments.map(ex),a=A.map(x=>x[0]).join(', ');if(c.type==='MemberExpression'){const o=c.object.name;if(tabs[o])return[`t_${o}(${a})`,tabs[o]];return c.property.name==='at'?[`texel(b_${o}, ${a})`,'vec4']:[`texture(b_${o}, ${a})`,'vec4']}
  if(B[c.name])return[`${c.name}(${a})`,c.name];if(scal.includes(c.name))return[`${c.name}(${a})`,'float'];return[`u_${c.name}(${a})`,fnT[c.name]]}}
 throw Error(e.type)}
const block=(s,pre='')=>{sc={v:{},up:sc};const r='{\n'+pre+(s.type==='BlockStatement'?s.body:[s]).map(st).join('')+'}\n';sc=sc.up;return r}
const st=s=>{switch(s.type){
 case'BlockStatement':return block(s)
 case'VariableDeclaration':return s.declarations.map(d=>{const a=ex(d.init);sc.v[d.id.name]=a[1];return`${a[1]} u_${d.id.name} = ${a[0]};\n`}).join('')
 case'ExpressionStatement':{const e=s.expression;if(e.type==='UpdateExpression')return ex(e.argument)[0]+'++;\n';return`${ex(e.left)[0]} ${e.operator} ${ex(e.right)[0]};\n`}
 case'IfStatement':return`if (${ex(s.test)[0]}) ${block(s.consequent)}`+(s.alternate?` else ${block(s.alternate)}`:'')+'\n'
 case'ForStatement':{sc={v:{},up:sc};const i=st(s.init).trim(),t=ex(s.test)[0],r=`for (${i} ${t}; u_${s.update.argument.name}++) {${st(s.body)}}\n`;sc=sc.up;return r}
 case'ForOfStatement':{if(s.right.name!=='pointers')throw Error('for of '+s.right.name);sc={v:{[s.left.declarations[0].id.name]:'hand'},up:sc}
  const r=`for (int h_i = 0; h_i < pc; h_i++) {vec4 h_where = pw[h_i]; vec4 h_info = pi[h_i]; vec2 h_at = h_where.xy * size; vec2 h_was = h_where.zw * size; float h_age = h_info.x; float h_down = h_info.y; float h_over = h_info.z; float h_gone = h_info.w;\n${block(s.body)}}\n`;sc=sc.up;return r}
 case'ReturnStatement':{const a=ex(s.argument);ret=a[1];return`return ${a[0]};\n`}
 case'ContinueStatement':return'continue;\n'
 case'BreakStatement':return'break;\n'}throw Error(s.type)}
const num=v=>v.type==='UnaryExpression'?'-'+n(v.argument.value):n(v.value)
for(const s of ast.body){if(s.type==='ExportDefaultDeclaration'){order=s.declaration.arguments[0].properties.find(p=>p.key.name==='passes').value.elements.map(e=>e.name);continue}
 if(s.type!=='VariableDeclaration')continue
 for(const d of s.declarations){const k=d.id.name,i=d.init;sc=undefined
  if(i.type==='ArrowFunctionExpression'){sc={v:{},up:undefined};const P=i.params.map((p,j)=>{sc.v[p.name]=vecParams[k][j];return vecParams[k][j]+' u_'+p.name}).join(', ');let b;if(i.body.type==='BlockStatement')b=st(i.body);else{const a=ex(i.body);ret=a[1];b=`{ return ${a[0]}; }\n`}fnT[k]=ret;code+=`${ret} u_${k}(${P}) ${b}`}
  else if(i.type==='CallExpression'&&i.callee.name==='table'){const E=i.arguments[0].elements,w=E[0].type==='ArrayExpression'?E[0].elements.length:1,T=w>1?'vec'+w:'float'
   const R=E.map(r=>w>1?`${T}(${r.elements.map(num).join(',')})`:num(r));tabs[k]=T;code+=`const ${T} T_${k}[${R.length}] = ${T}[${R.length}](${R.join(',')});\n${T} t_${k}(float i) { return T_${k}[clamp(int(i), 0, ${R.length-1})]; }\n`}
  else if(i.type==='CallExpression'&&i.callee.name==='values'){vals[k]=i.arguments[0].properties.map(p=>p.key.name)}
  else if(i.type==='CallExpression'&&(i.callee.name==='buffer'||i.callee.name==='picture')){const f=i.arguments.at(-1);sc={v:{},up:undefined};const o=i.callee.name==='buffer'?Object.fromEntries(i.arguments[0].properties.map(p=>[p.key.name,p.value.elements?p.value.elements.map(e=>e.value):p.value.value])):{};bufs[k]=o;const b=f.body.type==='BlockStatement'?st(f.body):`{ return ${ex(f.body)[0]}; }`;passes.push({k,o,b,pre:code.length})}
  else{const a=ex(i);gl[k]=a[1];code+=`const ${a[1]} u_${k} = ${a[0]};\n`}}}
const names=Object.keys(bufs).filter(k=>bufs[k].size),V=Object.values(vals).flat()
const head=`#version 300 es\nprecision highp float; precision highp int; precision highp sampler2D;\nuniform vec2 size; uniform vec4 composer; uniform float time; uniform float dt; uniform float ratio; uniform int pc; uniform vec4 pw[4]; uniform vec4 pi[4]; out vec4 color;\n${V.map(v=>`uniform float v_${v};`).join('')}\n${names.map(k=>`uniform sampler2D b_${k};`).join('\n')}\nvec4 texel(sampler2D s, vec2 c) { return texelFetch(s, clamp(ivec2(c), ivec2(0), textureSize(s, 0) - 1), 0); }\n`
console.log(JSON.stringify({values:V,passes:order.map(k=>{const p=passes.find(p=>p.k===k);return{k,o:p.o,s:head+code.slice(0,p.pre)+`vec4 run(vec2 p_cell, vec2 p_uv, vec2 p_point, float p_px) ${p.b}\nvoid main() { color = run(floor(gl_FragCoord.xy), gl_FragCoord.xy / ${p.o.size?`vec2(${p.o.size.map(n)})`:'(size * ratio)'}, gl_FragCoord.xy / ratio, 1. / ratio); }`}})}))
