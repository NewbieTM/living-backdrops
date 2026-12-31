// What happens in each clip. x, y are 0..1, y upwards. A press makes a click.
const press=(t0,x,y)=>t=>t>=t0-1e-3&&t<t0+1.1?[{where:[x,y,x,y],info:[Math.max(0,Math.round((t-t0)*30)/30),1,0,Math.max(0,t-t0-.1)]}]:[]
// A walk: legs of [seconds, dx, dy], cuts at seconds
const walk=(x,y,legs,cuts=[])=>t=>{let a=x,b=y,s=0,dx=0,dy=0;for(const[d,u,v]of legs){const k=Math.max(0,Math.min(d,t-s));a+=u*4*k;b+=v*4*k;if(t>=s&&t<s+d){dx=u;dy=v}s+=d}
return{x:a+dx*.6,y:b+dy*.6,cut:cuts.filter(c=>t>=c).length%8}}
const CLIPS={
 pond:{hands:t=>[...press(2.4,.5,.42)(t),...press(3.6,.36,.62)(t)]},
 sword:{hands:t=>[...press(.6,.4,.6)(t),...press(3,.45,.6)(t)]},
 ronin:{values:walk(303,429,[[.3,0,0],[1.8,-1,0],[.9,0,1],[1.2,-1,0]],[4.2])},
 roninwin:{values:walk(303,429,[[.6,0,0],[2.4,-1,0],[1,0,1]])},
}
