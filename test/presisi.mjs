import * as M from '../model.js';
import a from 'assert'; const f=v=>M.fmt(v,'m');
const l={id:'a',name:'L',x:-2500,z:0,rot:0,len:5000,w:600,items:[{id:'1',mode:'inline',at:0,L:2000,W:800}]};
a.equal(M.railTotal(l),3000);
let r=1;const R=n=>Math.floor((r=(r*48271)%2147483647)/2147483647*n);
for(let k=0;k<20000;k++){const i=l.items[R(l.items.length)];const o=R(7);
 if(o==0&&l.items.length<9){const L=100+R(1500),at=M.fit(l,'inline',L,R(l.len));if(at!==null)l.items.push({id:'x'+k,mode:'inline',at,L,W:700})}
 else if(o==1&&l.items.length>1)l.items.splice(R(l.items.length),1)
 else if(o==2)M.setLen(l,i,R(3000),f); else if(o==3)M.setAt(l,i,R(9000),f); else if(o==4)M.setLineLen(l,R(12000),f)
 else if(o==5){const s=M.segments(l).filter(s=>s.rail);if(s.length)M.setRail(l,s[R(s.length)],R(4000))}
 let x=0;for(const s of M.segments(l)){a.equal(s.s,x);a(Number.isInteger(s.e)&&s.e>s.s);x=s.e}a.equal(x,l.len)}
a.equal(M.parse('2,5 m','mm'),2500);a.equal(M.parse('2.005','m'),2005);a.equal(M.parse('200cm','m'),2000);a(isNaN(M.parse('abc','m')));a.equal(M.fmt(3000,'m'),'3 m');
for(const rot of[0,90,180,270]){const q={x:10,z:20,rot};a.deepEqual(M.toLine(q,...M.toWorld(q,300,-70)),[300,-70])}
console.log('ok 20000 operasi acak, total selalu eksak')
