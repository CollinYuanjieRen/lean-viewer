// Arrange the topics by their measured connections. Enumerating positions
// lets us minimize crossings exactly, with link length as a secondary objective.
export function topicLayout(ids, relations, compact, widths, heights) {
  const width=Math.max(...widths.values()), height=Math.max(...heights.values());
  const dx = width + (compact ? 15 : 36), dy = height + (compact ? 25 : 30);
  const n=ids.length,cols=compact?2:Math.ceil(Math.sqrt(n));
  const layouts=[ids.map((_,i)=>[i%cols,Math.floor(i/cols)])];
  if(!compact && n>3){
    const ring=Array.from({length:n-1},(_,i)=>{
      const t=2*Math.PI*i/(n-1);
      return [1.65*Math.cos(t),1.15*Math.sin(t)];
    });
    layouts.push([...ring,[0,0]]);
  }
  const edges = relations.map(e => [ids.indexOf(e.from), ids.indexOf(e.to)]);
  const orient = (a,b,p) => (b.x-a.x)*(p.y-a.y)-(b.y-a.y)*(p.x-a.x);
  function score(pos) {
    let collisions=0,crossings=0,length=0;
    for(const [j,[a,b]] of edges.entries()){
      const p=pos[a], q=pos[b];
      length+=Math.hypot(p.x-q.x,p.y-q.y);
      for(let k=0;k<ids.length;k++){
        if(k===a||k===b)continue;
        const r=pos[k], t=((r.x-p.x)*(q.x-p.x)+(r.y-p.y)*(q.y-p.y)) /
          ((q.x-p.x)**2+(q.y-p.y)**2);
        if(t>0 && t<1 && Math.abs(p.x+t*(q.x-p.x)-r.x)<width/2 &&
           Math.abs(p.y+t*(q.y-p.y)-r.y)<height/2)collisions++;
      }
      for(const [c,d] of edges.slice(0,j)){
        if(orient(p,q,pos[c])*orient(p,q,pos[d])<0 &&
           orient(pos[c],pos[d],p)*orient(pos[c],pos[d],q)<0)crossings++;
      }
    }
    return collisions*1e8+crossings*1e5+Math.round(length);
  }
  let best, bestCost=Infinity;
  function visit(order,free) {
    if(!free.length){
      const cost=score(order);
      if(cost<bestCost){best=order;bestCost=cost}
      return;
    }
    for(const p of free)visit([...order,p],free.filter(x=>x!==p));
  }
  for(const layout of layouts){
    const xs=layout.map(p=>p[0]),ys=layout.map(p=>p[1]);
    const slots=layout.map(([x,y])=>({x:10+(x-Math.min(...xs))*dx,y:10+(y-Math.min(...ys))*dy}));
    if(n<=7){visit([],slots);continue}
    // For larger editions, improve the grid by swapping pairs of topics.
    let order=slots,cost=score(slots);
    for(let pass=0;pass<n;pass++){
      let improved=false;
      for(let i=0;i<n;i++)for(let j=0;j<i;j++){
        const next=order.slice();[next[i],next[j]]=[next[j],next[i]];
        const candidate=score(next);
        if(candidate<cost){order=next;cost=candidate;improved=true}
      }
      if(!improved)break;
    }
    visit(order,[]);
  }
  const boxes=new Map(ids.map((id,i)=>{
    const w=widths.get(id),h=heights.get(id),p=best[i];
    return [id,{x:p.x+(width-w)/2,y:p.y+(height-h)/2,w,h}];
  }));
  if(compact){
    let y=10;
    for(const rowY of [...new Set(best.map(p=>p.y))].sort((a,b)=>a-b)){
      const row=ids.filter((_,i)=>best[i].y===rowY).map(id=>boxes.get(id));
      const rowHeight=Math.max(...row.map(b=>b.h));
      for(const box of row)box.y=y+(rowHeight-box.h)/2;
      y+=rowHeight+25;
    }
  }
  return {boxes,w:Math.max(...best.map(p=>p.x+width))+10,h:Math.max(...[...boxes.values()].map(p=>p.y+p.h))+10};
}
