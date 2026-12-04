import { topicLayout } from './overview.mjs';
import { mountContextButton } from './handoff.mjs';
const $=id=>document.getElementById(id);
const dom=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;return el};
const btn=(label,action)=>{const el=dom('button','',label);el.type='button';el.onclick=action;return el};
const response=await fetch('graph.json');
if(!response.ok)throw Error('The proof graph is unavailable');
const {nodes,modules,meta,sections,maps,sheets,overview:atlas,edition}=await response.json();
const byName=new Map(nodes.map((n,i)=>[n[0],i])), users=nodes.map(()=>[]);
nodes.forEach((n,i)=>n[3].forEach(j=>users[j].push(i)));
const nf=new Intl.NumberFormat(), fmt=n=>nf.format(n);
const short=i=>nodes[i][0].split('.').pop();
// Keep uncurated declarations identifiable when several modules use the same short name.
const suffixCounts=new Map();
for (const [name] of nodes) {
  const parts=name.split('.');
  for(let j=parts.length-1;j>=0;j--){
    const suffix=parts.slice(j).join('.');
    suffixCounts.set(suffix,(suffixCounts.get(suffix)||0)+1);
  }
}
const labels=nodes.map(([full],i)=>{
  if (meta[i]?.label) return meta[i].label;
  const parts=full.split('.');
  let start=parts.length-1;
  while(start>0 && suffixCounts.get(parts.slice(start).join('.'))>1) start--;
  const leaf=parts.at(-1), aux=/^_proof_(\d+(?:_\d+)*)$/.exec(leaf);
  if(!aux) return parts.slice(start).join('.');
  const parent=parts.slice(0,-1).join('.');
  const owner=meta[byName.get(parent)]?.label || parts.slice(Math.min(start,parts.length-2),-1).join('.');
  return 'Auxiliary proof '+aux[1].replaceAll('_','.')+' · '+owner;
});
const label=i=>labels[i];
function appendSymbol(element, i) {
  if (!meta[i]?.math) return;
  const symbol=dom('span','math-symbol');
  symbol.innerHTML=meta[i].math; // MathML produced at build time from the edition dictionary.
  element.append(symbol);
}
const role=i=>nodes[i][2]==='theorem'?'thm':['definition','inductive','opaque'].includes(nodes[i][2])?'def':'other';
const roleText=i=>({thm:'Theorem / lemma',def:'Definition / specification',other:nodes[i][2]})[role(i)];
const map=$('map'), world=$('world'), detail=$('detail');
let overview=maps[0], home=overview.nodes[0];
const mapById=new Map(maps.map(m=>[m.id,m]));
let selectedRelation;
function sectionFor(id,topic=overview){
  if(sections[id])return id;
  return topic.nodes.find(g=>sections[g].nodes.includes(id)) ??
    Object.keys(sections).map(Number).find(g=>sections[g].nodes.includes(id)) ?? topic.nodes[0];
}
let state, camera={x:0,y:0,k:1}, extent, drag, pages=[0,0], currentKey='',renderSerial=0;
const parents=new Map(), cameras=new Map(), sourceMemo=new Map();
const codeUrl=i=>'source.html?m='+nodes[i][1]+'&name='+encodeURIComponent(modules[nodes[i][1]])+(nodes[i][5]?'#L'+nodes[i][5]:'');
function uri(level,group=home,id=group){
  return level===0?'#atlas':level===1?'#overview':level===2?'#component/'+encodeURIComponent(nodes[group][0]):'#declaration/'+encodeURIComponent(nodes[group][0])+'/'+encodeURIComponent(nodes[id][0]);
}
function navigate(level,group=home,id=group,topic=overview){
  const url=new URL(location.href);
  if(level===0)url.searchParams.delete('map');
  else url.searchParams.set('map',topic.id);
  url.hash=uri(level,group,id);
  if(url.href!==location.href){history.pushState(null,'',url);readRoute(true)}
  else map.focus({preventScroll:true});
}
function openTopic(topic){navigate(1,topic.nodes[0],topic.nodes[0],topic)}
let endLevelZoom;
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');

function anchorPoint(view, other){
  // Level two contains neighboring maps, sometimes with the same declaration.
  const id=view.level===1 ? other.group : view.level===2 && other.level===3 ? other.id : view.id;
  const element=view.level===0 ? world.querySelector('[data-topic="'+other.topic+'"]') :
    world.querySelector('[data-lean-node="'+CSS.escape(nodes[id][0])+'"]');
  const bounds=map.getBoundingClientRect(), box=element?.getBoundingClientRect();
  if(box && box.right>bounds.left && box.left<bounds.right && box.bottom>bounds.top && box.top<bounds.bottom){
    return {x:(box.left+box.right)/2-bounds.left,y:(box.top+box.bottom)/2-bounds.top};
  }
  return {x:bounds.width/2,y:bounds.height/2};
}

function prepareLevelZoom(previous,next){
  if(!previous || previous.level===next.level || reducedMotion.matches)return;
  const from=anchorPoint(previous,next);
  const plane=world.parentElement, outgoing=plane.cloneNode(true);
  outgoing.inert=true;
  outgoing.setAttribute('aria-hidden','true');
  for(const el of outgoing.querySelectorAll('[id]'))el.removeAttribute('id');
  return ()=>{
    const to=anchorPoint(next,previous), dx=to.x-from.x, dy=to.y-from.y;
    const scale=next.level>previous.level ? 1.65 : 1/1.65;
    const rest={transform:'translate(0px,0px) scale(1)',opacity:1};
    const offset=(x,y,k)=>({transform:`translate(${x}px,${y}px) scale(${k})`,opacity:0});
    map.append(outgoing);
    outgoing.style.transformOrigin=`${from.x}px ${from.y}px`;
    plane.style.transformOrigin=`${to.x}px ${to.y}px`;
    const timing={duration:380,easing:'cubic-bezier(.35,0,.2,1)',fill:'both'};
    const leave=outgoing.animate([rest,offset(dx,dy,scale)],timing);
    const enter=plane.animate([offset(-dx,-dy,1/scale),rest],timing);
    endLevelZoom=()=>{
      enter.onfinish=null;
      enter.cancel(); leave.cancel();
      outgoing.remove();
      plane.style.removeProperty('transform-origin');
      endLevelZoom=undefined;
    };
    enter.onfinish=endLevelZoom;
  };
}
reducedMotion.addEventListener('change',()=>{if(reducedMotion.matches)endLevelZoom?.()});

function readRoute(focus=false){
  const part=location.hash.slice(1).split('/');
  const find=v=>{try{return byName.get(decodeURIComponent(v||''))}catch{return undefined}};
  let group=find(part[1]),id=find(part[2]);
  const requested=mapById.get(new URLSearchParams(location.search).get('map'));
  const sectionKnown=Object.hasOwn(sections,group);
  const member=(m,g)=>m.nodes.includes(g) || m.applications.includes(g) || m.nodes.some(i=>sections[i].nodes.includes(g));
  overview=sectionKnown && !(requested && member(requested,group))
    ? maps.find(m=>m.nodes.includes(group)) ?? maps.find(m=>m.applications.includes(group)) ?? requested ?? maps[0] : requested ?? maps[0];
  home=overview.nodes[0];
  if(!sectionKnown)group=home;
  const level=part[0]==='declaration'&&id!==undefined?3:part[0]==='component'&&sectionKnown?2:
    (part[0]==='overview'||!part[0]) && requested?1:0;
  if(level!==3)id=level===2?group:home;
  const next={level,group,id,topic:overview.id};
  const key=level===0?'#atlas':overview.id+uri(level,group,id);
  if(currentKey===key)return;
  endLevelZoom?.();stopPan();
  if(currentKey)cameras.set(currentKey,{...camera});
  if(focus && state && level===state.level+1)parents.set(key,{...state});
  const animate=prepareLevelZoom(state,next);
  state=next;currentKey=key;pages=[0,0];render();animate?.();
  $('hits').hidden=true;$('find').value='';if(focus)map.focus({preventScroll:true});
}
const ascending=(a,b)=>Number(!meta[a])-Number(!meta[b])||label(a).localeCompare(label(b));
function direct(){
  const id=state.id;
  const lists=[users[id],nodes[id][3]].map((all,j)=>[...all].sort(ascending).slice(pages[j]*6,pages[j]*6+6));
  return {nodes:[...new Set([...lists[0],id,...lists[1]])],
    edges:[...lists[0].map(i=>[i,id,[]]),...lists[1].map(i=>[id,i,[]])],lists};
}
function measureFormulaWidths(){
  const probes=dom('div','map-nodes');
  probes.style.visibility='hidden';
  const measured=[];
  for(const [key,entry] of Object.entries(meta)){
    if(!entry.math)continue;
    const id=Number(key),node=dom('button','mapnode '+role(id));
    node.style.width='max-content';
    appendSymbol(node,id);
    probes.append(node);
    measured.push([id,node]);
  }
  world.append(probes);
  // offsetWidth includes the node padding and border, independent of the map zoom.
  const widths=new Map(measured.map(([id,node])=>[id,node.offsetWidth+1]));
  probes.remove();
  return widths;
}
const formulaWidths=measureFormulaWidths();
function dimensions(id){
  const count=meta[id]?.count??nodes[id][3].length+1;
  const scale=Math.min(1,Math.log2(count+1)/14);
  const width=Math.max(Math.round(145+scale*65),label(id).length>45?215:0,formulaWidths.get(id)??0);
  const lines=Math.max(2,Math.ceil(label(id).length/Math.max(12,Math.floor((width-25)/9))));
  return {w:width,h:Math.round(76+scale*10)+18*(Math.min(lines,4)-2)+(meta[id]?.math?23:0)};
}
function layout(view){
  let layers=[];
  if(view.lists){
    const rows=a=>Array.from({length:Math.ceil(a.length/3)},(_,i)=>a.slice(i*3,i*3+3));
    layers=[...rows(view.lists[0]),[state.id],...rows(view.lists[1].filter(i=>!view.lists[0].includes(i)))];
  }else{
    const rank=new Map(view.nodes.map(i=>[i,0]));
    // Topics grow from shared rules to applications. Proof drilldowns grow from a result to its premises.
    const dependencies=state.level===1?view.edges.map(([result,premise])=>[premise,result]):view.edges;
    for(let j=0;j<view.nodes.length;j++)for(const [from,to] of dependencies)rank.set(to,Math.max(rank.get(to),rank.get(from)+1));
    for(const i of view.nodes)(layers[rank.get(i)]??=[]).push(i);
    // Order each row by the centers of its incident neighbors in the next row.
    // Sorting is stable, so tied nodes keep their edition order.
    for(let sweep=0;sweep<3;sweep++){
      const positions=new Map();
      const rows=sweep%2===0?layers:[...layers].reverse();
      for(const row of rows){
        const center=new Map(row.map((id,i)=>{
          const adjacent=view.edges.flatMap(([a,b])=>a===id&&positions.has(b)?[positions.get(b)]:
            b===id&&positions.has(a)?[positions.get(a)]:[]);
          return [id,adjacent.length?adjacent.reduce((s,x)=>s+x,0)/adjacent.length:(i+.5)/row.length];
        }));
        row.sort((a,b)=>center.get(a)-center.get(b));
        row.forEach((id,i)=>positions.set(id,(i+.5)/row.length));
      }
    }
  }
  if(state.level>=2 && !view.lists)layers=layers.flatMap(row=>Array.from({length:Math.ceil(row.length/5)},(_,j)=>row.slice(j*5,j*5+5)));
  const sizes=new Map(view.nodes.map(i=>[i,dimensions(i)])),gap=27,vgap=33;
  const rowW=layers.map(layer=>layer.reduce((v,i)=>v+sizes.get(i).w,0)+(layer.length-1)*gap);
  const w=Math.max(...rowW)+20, boxes=new Map();let y=10;
  for(const [j,row] of layers.entries()){
    let x=(w-rowW[j])/2;const h=Math.max(...row.map(i=>sizes.get(i).h));
    for(const i of row){const box={x,y:y+(h-sizes.get(i).h)/2,...sizes.get(i)};boxes.set(i,box);x+=box.w+gap}
    y+=h+vgap;
  }
  return {w,h:y-vgap+10,boxes};
}
function transform(){
  endLevelZoom?.();
  world.style.transform = `translate3d(${camera.x}px, ${camera.y}px, 0) scale(${camera.k})`;
  const label = Math.round(camera.k * 100) + '%';
  if ($('percent').textContent !== label) $('percent').textContent = label;
}
function fit(readable=false){
  if(!extent||!map.clientWidth)return;
  const scale=Math.min(1.15,(map.clientWidth-24)/extent.w,(map.clientHeight-62)/extent.h);
  const floor=state.level===0?0:map.clientWidth<560?.9:state.level===1?.82:0;
  const k=readable?Math.max(floor,scale):scale;
  const cx=k>scale ? Math.max(map.clientWidth/(2*k),Math.min(extent.w-map.clientWidth/(2*k),extent.cx)) : extent.w/2;
  const y=k>scale && extent.h*k>map.clientHeight
    ? Math.min(12,Math.max(map.clientHeight-extent.h*k-24,map.clientHeight/2-extent.cy*k))
    : Math.max(12,(map.clientHeight-36-extent.h*k)/2);
  camera={k,x:map.clientWidth/2-(extent.x+cx)*k,y:y-(extent.y??0)*k};
  transform();
}
function zoom(factor,x=map.clientWidth/2,y=map.clientHeight/2){
  const k=Math.min(2.5,Math.max(.2,camera.k*factor));
  camera={k,x:x-(x-camera.x)*k/camera.k,y:y-(y-camera.y)*k/camera.k};transform();
}
function openNode(i,group){
  if(state.level===1 && sections[i])navigate(2,i,i);
  else{
    if(state.level===1)group=sectionFor(i);
    navigate(3,group,i);
  }
}
const svgTag=n=>document.createElementNS('http://www.w3.org/2000/svg',n);
function overviewPane(relation){
  detail.replaceChildren();
  if(!relation){
    detail.append(dom('h2','chapter-name',edition.title),dom('p','',edition.subtitle));
    if(atlas.edges.length)detail.append(dom('h3','','Connections'));
    const names=dom('ul','topic-results connections');
    for(const edge of atlas.edges){
      const li=dom('li'),b=btn(mapById.get(edge.from).title+' · '+mapById.get(edge.to).title,()=>chooseConnection(edge));
      b.className='inspectlink';li.append(b);names.append(li);
    }
    detail.append(names);return;
  }
  const first=mapById.get(relation.from),second=mapById.get(relation.to);
  const back=btn('All connections',()=>chooseConnection(null));back.className='inspectlink';detail.append(back);
  detail.append(dom('h2','chapter-name',first.title+' · '+second.title));
  function sourceButton(id,topic){
    const b=btn(label(id),()=>navigate(3,sectionFor(id,topic),id,topic));b.className='inspectlink';b.title=nodes[id][0];return b;
  }
  if(relation.shared.length){
    detail.append(dom('h3','','Shared declarations'));
    const list=dom('ul','topic-results');
    for(const id of relation.shared){const item=dom('li');item.append(sourceButton(id,first));list.append(item)}
    detail.append(list);
  }
  for(const [paths,from,to] of [[relation.forward,first,second],[relation.reverse,second,first]]){
    if(!paths.length)continue;
    detail.append(dom('h3','','From '+from.title+' to a prerequisite in '+to.title));
    const showPath=([a,b,via],parent)=>{
      const list=dom('ol','proof-witness');
      for(const i of [a,...via,b]){const li=dom('li');li.append(sourceButton(i,i===b?to:from));list.append(li)}
      parent.append(list);
    };
    showPath(paths[0],detail);
    if(paths.length>1){
      const more=dom('details');more.append(dom('summary','',paths.length-1+' more '+(paths.length===2?'path':'paths')));
      paths.slice(1).forEach(path=>showPath(path,more));detail.append(more);
    }
  }
}
function chooseConnection(relation){
  selectedRelation=relation;
  for(const g of $('edges').querySelectorAll('[data-topics]')){
    const active=!!relation && g.dataset.topics===relation.from+' '+relation.to;
    g.classList.toggle('chosen',active);
  }
  overviewPane(relation);
}
const topicGeometries=new Map();
function topicButton(id){
  const topic=mapById.get(id),b=btn('',()=>openTopic(topic));
  b.className='mapnode topic-node';b.dataset.topic=id;
  b.setAttribute('aria-label',topic.title+', open proof topic');
  b.append(dom('b','',topic.title));
  if(topic.formula)appendSymbol(b,byName.get(topic.formula));
  else b.append(dom('span','topic-note',topic.note));
  return b;
}
function topicGeometry(){
  const holder=$('nodes');
  const compact=map.clientWidth<560;
  if(!topicGeometries.has(compact)){
    const widths=new Map(),heights=new Map();
    for(const id of atlas.nodes){
      const sample=topicButton(id);
      const symbolWidth=formulaWidths.get(byName.get(mapById.get(id).formula))??0;
      const width=Math.max(compact?152:204,symbolWidth+4);
      widths.set(id,width);
      sample.style.cssText='visibility:hidden;width:'+width+'px;height:auto';
      holder.append(sample);heights.set(id,sample.offsetHeight+2);sample.remove();
    }
    topicGeometries.set(compact,topicLayout(atlas.nodes,atlas.edges,compact,widths,heights));
  }
  return topicGeometries.get(compact);
}
function drawAtlas(){
  const svg=$('edges'),holder=$('nodes');
  svg.replaceChildren();holder.replaceChildren();
  const {boxes,w,h}=topicGeometry();
  extent={x:0,w,h,cx:w/2,cy:h/2};
  world.style.width=w+'px';world.style.height=h+'px';
  svg.setAttribute('width',w);svg.setAttribute('height',h);
  for(const relation of atlas.edges){
    const {from,to}=relation,p=boxes.get(from),q=boxes.get(to),g=svgTag('g');
    g.dataset.topics=from+' '+to;
    const line=svgTag('line');line.setAttribute('class','topic-link');
    for(const [attr,v] of Object.entries({x1:p.x+p.w/2,y1:p.y+p.h/2,x2:q.x+q.w/2,y2:q.y+q.h/2}))line.setAttribute(attr,v);
    g.append(line);
    svg.append(g);
  }
  svg.setAttribute('aria-hidden','true');
  for(const id of atlas.nodes){
    const box=boxes.get(id),b=topicButton(id);
    for(const [k,v] of Object.entries({left:box.x,top:box.y,width:box.w,height:box.h}))b.style[k]=v+'px';
    holder.append(b);
  }
  if(cameras.has('#atlas')){camera={...cameras.get('#atlas')};transform()}else fit(true);
  chooseConnection(selectedRelation);
}

const sheetCache=new Map();
function sheetGeometry(sheet){
  const key=(sheet===sheets[0]?'topics':'proofs')+':'+(map.clientWidth<560);
  if(sheetCache.has(key))return sheetCache.get(key);
  const owners=new Map(),allowed=new Set(sheet.nodes);
  function assign(topic,ids){for(const i of ids)if(allowed.has(i)&&!owners.has(i))owners.set(i,topic)}
  for(const t of maps)assign(t,t.nodes);
  for(const t of maps)assign(t,t.applications);
  for(const t of maps)for(const i of [...t.nodes,...t.applications])assign(t,sections[i].expanded.nodes);
  // A deep-linked component can be a prerequisite without being a chapter head.
  for(const i of sheet.nodes)if(!owners.has(i))assign(maps.find(t=>[...t.nodes,...t.applications].some(g=>sections[g].expanded.nodes.some(j=>sections[j]?.expanded.nodes.includes(i))))??maps[0],[i]);
  const coarse=topicGeometry(),regions=new Map();
  for(const t of maps){
    const local=sheet.nodes.filter(i=>owners.get(i)===t);
    const edges=sheet===sheets[0]?[...sheet.edges,...t.edges]:sheet.edges;
    if(!local.length)continue;
    const geo=layout({nodes:local,edges:edges.filter(([a,b])=>owners.get(a)===t&&owners.get(b)===t)});
    const c=coarse.boxes.get(t.id);
    regions.set(t,{geo,cx:c.x+c.w/2,cy:c.y+c.h/2,w:geo.w,h:geo.h+36});
  }
  // Keep the overview's row and column order, packing each row to its measured width.
  const rows=new Map(),gap=24;
  for(const r of regions.values()){
    const row=Math.round(r.cy);
    if(!rows.has(row))rows.set(row,[]);
    rows.get(row).push(r);
  }
  const placed=[];
  for(const [,row] of [...rows].sort(([a],[b])=>a-b)){
    row.sort((a,b)=>a.cx-b.cx);
    let x=-(row.reduce((w,r)=>w+r.w,0)+(row.length-1)*gap)/2;
    for(const r of row){
      r.x=x;x+=r.w+gap;
      const above=placed.filter(a=>a.x<r.x+r.w+gap && r.x<a.x+a.w+gap);
      r.y=Math.max(0,...above.map(a=>a.y+a.h+gap));
    }
    placed.push(...row);
  }
  const boxes=new Map();
  for(const a of regions.values()){
    for(const [i,b] of a.geo.boxes)boxes.set(i,{...b,x:a.x+b.x,y:a.y+36+b.y});
  }
  const result={owners,regions,boxes};sheetCache.set(key,result);return result;
}
function diagram(view){
  const svg=$('edges'),holder=$('nodes');svg.replaceChildren();holder.replaceChildren();
  svg.setAttribute('aria-hidden','true');
  const level=state.level,sheet=sheets[level===1?0:1];
  const scene=sheetGeometry(sheet),boxes=new Map(scene.boxes);
  const owner=i=>scene.owners.get(i)??overview;
  const focus=new Set(view.nodes);
  // At source depth keep the proof map and unfold direct Lean references around the selection.
  const homeBox=scene.regions.get(overview)??scene.regions.get(owner(state.group));
  if(level===3){
    const anchor=boxes.get(state.id)??boxes.get(state.group)??homeBox;
    const cells=[...boxes.values()];
    const missing=[state.id,...view.nodes].filter((i,j,all)=>!boxes.has(i)&&all.indexOf(i)===j);
    let ring=0;
    while(missing.length){
      for(let dy=-ring;dy<=ring&&missing.length;dy++)for(let dx=-ring;dx<=ring&&missing.length;dx++){
        if(Math.max(Math.abs(dx),Math.abs(dy))!==ring)continue;
        const i=missing[0],b={...dimensions(i),x:anchor.x+dx*195,y:anchor.y+dy*113};
        if(cells.some(q=>b.x<q.x+q.w+10&&q.x<b.x+b.w+10&&b.y<q.y+q.h+10&&q.y<b.y+b.h+10))continue;
        missing.shift();boxes.set(i,b);cells.push(b);
      }
      ring++;
    }
  }
  const selected=boxes.get(state.id);
  const focal=level===1?homeBox:{x:selected.x+selected.w/2-360,y:selected.y+selected.h/2-220,w:720,h:440};
  extent={...focal,cx:selected.x+selected.w/2-focal.x,cy:selected.y+selected.h/2-focal.y};
  world.style.width=world.style.height='1px';
  svg.setAttribute('width','1');svg.setAttribute('height','1');
  const pairs=new Map(sheet.edges.map(e=>[e[0]+','+e[1],e]));
  for(const e of view.edges)pairs.set(e[0]+','+e[1],e);
  for(const [a,b,via] of pairs.values()){
    const p=boxes.get(a),q=boxes.get(b),line=svgTag('line');
    const coords=r=>[r.x+r.w/2,r.y+r.h/2], [x,y]=coords(p),[u,v]=coords(q);
    const cross=owner(a)!==owner(b);
    for(const [k,z] of Object.entries({x1:x,y1:y,x2:u,y2:v}))line.setAttribute(k,z);
    line.setAttribute('class','edge '+(via.length?'via ':'')+(cross?'across ':'')+(a===state.id||b===state.id?'focus':owner(a)!==overview&&owner(b)!==overview?'distant':''));
    line.dataset.result=a;line.dataset.premise=b;
    svg.append(line);
  }
  for(const [t,r] of scene.regions){
    const h=btn(t.title,()=>navigate(level,t.nodes[0],t.nodes[0],t));h.className='region-title';
    Object.assign(h.style,{left:r.x+'px',top:r.y+'px',width:r.w+'px'});holder.append(h);
  }
  for(const [i,r] of boxes){
    const t=owner(i);
    const group=t===overview&&focus.has(i)?state.group:sectionFor(i,t);
    const b=btn('',()=>level===1?navigate(2,i,i,t):navigate(3,group,i,t));
    b.className='mapnode '+role(i)+(i===state.id?' current':'');b.title=nodes[i][0];
    b.dataset.leanNode=nodes[i][0];b.dataset.atlasGroup=nodes[group][0];b.dataset.region=owner(i).id;
    for(const [k,z] of Object.entries({left:r.x,top:r.y,width:r.w,height:r.h}))b.style[k]=z+'px';
    b.append(dom('b','',label(i)));appendSymbol(b,i);
    const count=level===3?nodes[i][3].length:meta[i]?.count??1;
    b.append(dom('small','',fmt(count)+(level===3?' direct ref':' declaration')+(count===1?'':'s')));holder.append(b);
  }
  if(cameras.has(currentKey)){camera={...cameras.get(currentKey)};transform()}else fit(true);
}
function pager(view){
  for(const [j,list] of [users[state.id],nodes[state.id][3]].entries()){
    if(!list.length)continue;
    const bar=dom('div','pager'),suffix=j?'prerequisites':'users', pos=pages[j]*6;
    bar.append(dom('span','',suffix+' '+(pos+1)+'–'+Math.min(pos+6,list.length)+' of '+fmt(list.length)+' '));
    if(list.length>6)for(const [delta,title] of [[-1,'‹'],[1,'›']]){
      const b=btn(title,()=>{pages[j]+=delta;cameras.delete(currentKey);render()});b.setAttribute('aria-label',(delta<0?'Previous ':'Next ')+suffix);
      b.disabled=delta<0?pos===0:pos+6>=list.length;bar.append(b);
    }
    detail.append(bar);
    const entries=dom('ul','topic-results');
    for(const i of view.lists[j]){
      const li=dom('li');li.append(btn(label(i),()=>navigate(3,state.group,i)));entries.append(li);
    }
    detail.append(entries);
  }
}
function writePane(view){
  const {id,level,group}=state, row=nodes[id], serial=++renderSerial;
  detail.replaceChildren();detail.id='detail';
  if(level===1){
    detail.append(dom('h2','chapter-name',overview.title));
    if(overview.formula)appendSymbol(detail,byName.get(overview.formula));
    detail.append(dom('p','',overview.prose));
    const list=dom('ul','topic-results');
    for(const i of overview.nodes){
      const li=dom('li'),open=btn(label(i),()=>openNode(i,group));
      open.className='inspectlink';
      li.append(open);list.append(li);
    }
    detail.append(list);
  }else{
    const badge=dom('div','kind');badge.append(dom('i','dot '+role(id)),document.createTextNode(roleText(id)));
    const title=dom('h2','chapter-name',label(id));detail.append(badge,title);appendSymbol(detail,id);
    if(meta[id]?.reference){
      const url=meta[id].sourceUrl, ref=dom(url?'a':'div','kind reference',meta[id].reference);
      if(url){ref.href=url;ref.target='_blank';ref.rel='noopener'}
      detail.append(ref);
    }
    if(meta[id]?.text)detail.append(dom('p','',meta[id].text));
    else detail.append(dom('p','',nodes[id][3].length+' direct project references. '+fmt(users[id].length)+' declarations in this proof refer to it.'));
    detail.append(dom('code','',row[0]));
    const link=dom('a','chapter-source',row[5]?'Open Lean source · line '+row[5]+' ↗':'Open source module ↗');link.href=codeUrl(id);link.target='_blank';link.rel='noopener';detail.append(link);
  }
  const applications=level===1?overview.applications:level===2?sections[group].applications:[];
  if(applications?.length){
    const examples=dom('details');
    examples.append(dom('summary','','Applications ('+applications.length+')'));
    for(const i of applications){
      const link=btn(label(i),()=>navigate(2,i,i));link.className='inspectlink';
      const item=dom('p');item.append(link);examples.append(item);
    }
    detail.append(examples);
  }
  if(level===3){
    pager(view);
    if(row[4])detail.append(dom('p','kind',fmt(row[4])+' direct references outside the project scope.'));
    if(row[5]){
      const d=dom('details'),summary=dom('summary','','Source excerpt'),pre=dom('pre');d.append(summary,pre);detail.append(d);
      const load=()=>{
        if(!sourceMemo.has(row[1]))sourceMemo.set(row[1],fetch('source/'+row[1]+'.txt').then(r=>r.text()));
        sourceMemo.get(row[1]).then(s=>{if(serial===renderSerial){const lines=s.split('\n').slice(row[5]-1,row[5]+20);let stop=lines.findIndex((l,i)=>i>0&&/^\S/.test(l)&&!/^(?:where|end\b)/.test(l));pre.textContent=lines.slice(0,stop<0?lines.length:stop).join('\n');}});
      };load();
    }
  }
  {
    const sheet=sheets[level===1?0:1],scene=sheetGeometry(sheet),focus=new Set(view.nodes);
    const edges=new Map(view.edges.map(e=>[e[0]+','+e[1],e]));
    for(const e of sheet.edges){
      const [a,b]=e;
      if(scene.owners.get(a)!==scene.owners.get(b) && (focus.has(a)||focus.has(b)))edges.set(a+','+b,e);
    }
    const paths=dom('details');paths.append(dom('summary','','Dependency paths ('+edges.size+')'));
    for(const [a,b,via] of edges.values()){const d=dom('details'),ol=dom('ol');d.append(dom('summary','',label(a)+' → '+label(b)+(via.length?' · '+via.length+' intermediate':' · direct')));
      for(const i of [a,...via,b]){const li=dom('li'),link=btn(label(i),()=>navigate(3,group,i));link.title=nodes[i][0];li.append(link);ol.append(li)}d.append(ol);paths.append(d)}
    detail.append(paths);
  }
}
function render(){
  const {level,group}=state;
  map.dataset.level=String(level);
  const nav=$('crumbs');nav.replaceChildren();
  const steps=[['Proof atlas',0],...(level>0?[[overview.title,1]]:[]),...(level>1?[[label(group),2]]:[]),...(level>2?[['Lean declarations',3]]:[])];
  for(const [txt,n] of steps){if(n)nav.append(dom('span','crumbsep','›'));const b=btn(txt,()=>navigate(n,group,state.id));if(n===level)b.setAttribute('aria-current','page');nav.append(b)}
  $('up').disabled=level===0;
  $('plus').title='Zoom in (+)';
  $('minus').title='Zoom out (−)';
  $('hint').textContent=['Select a topic to reveal the declarations behind its connections.',
    'Drag to pan between topics. Inspect dependency paths in the side panel.',
    'Pan to neighboring proofs or select a declaration to unfold its direct references.',
    'The selected declaration and its direct references share the map with the surrounding proofs.'][level];
  $('stats').textContent='WASD / arrows to pan · Esc to go up';
  if(level===0){drawAtlas();return}
  const view=level===1?overview:level===2?sections[group].expanded:direct();
  diagram(view);writePane(view);
}
function up(){
  const parent=parents.get(currentKey);
  if(parent)navigate(parent.level,parent.group,parent.id,mapById.get(parent.topic));
  else if(state.level>0)navigate(state.level-1,state.group,state.group);
}
$('up').onclick=up;$('plus').onclick=()=>zoom(1.2);$('minus').onclick=()=>zoom(1/1.2);$('fit').onclick=()=>fit();
const panKeys = new Set(['w', 'a', 's', 'd', 'arrowup', 'arrowleft', 'arrowdown', 'arrowright']);
const held = new Set();
let frame = 0, lastFrame = 0, started = 0, fastPan = false;

function moveCamera(distance) {
  const down = (a, b) => Number(held.has(a) || held.has(b));
  const x = down('a', 'arrowleft') - down('d', 'arrowright');
  const y = down('w', 'arrowup') - down('s', 'arrowdown');
  const length = Math.hypot(x, y);
  if (!length) return;
  camera.x += distance * x / length;
  camera.y += distance * y / length;
  transform();
}

function panFrame(now) {
  // A brief ramp gives fine control near rest. Distance is in screen pixels.
  const elapsed = Math.max(0, now - lastFrame);
  const ramp = Math.min(1, Math.max(0, now - started) / 220);
  const speed = (55 + 275 * ramp) * (fastPan ? 2 : 1);
  moveCamera(speed * Math.min(32, elapsed) / 1000);
  lastFrame = now;
  frame = requestAnimationFrame(panFrame);
}

function stopPan() {
  cancelAnimationFrame(frame);
  frame = 0;
  held.clear();
  fastPan = false;
}

document.addEventListener('keydown', e => {
  if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.isComposing ||
      e.target.closest('input,textarea,select,[contenteditable]')) return;
  if (!document.activeElement?.closest('.frame') && document.activeElement !== document.body) return;
  const key = e.key.toLowerCase();
  fastPan = e.shiftKey;
  if (panKeys.has(key)) {
    e.preventDefault();
    if (e.repeat || held.has(key)) return;
    held.add(key);
    if (!frame) {
      moveCamera(2);
      started = lastFrame = performance.now();
      frame = requestAnimationFrame(panFrame);
    }
  } else if (key === 'escape') {
    e.preventDefault(); up();
  } else if (key === '+' || key === '=') {
    e.preventDefault(); zoom(1.2);
  } else if (key === '-') {
    e.preventDefault(); zoom(1/1.2);
  }
});
document.addEventListener('keyup', e => {
  fastPan = e.shiftKey;
  if (held.delete(e.key.toLowerCase()) && !held.size) stopPan();
});
document.addEventListener('focusin', e => { if (!map.contains(e.target)) stopPan(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) stopPan(); });
window.addEventListener('blur', stopPan);
let pinch=null;
map.onpointerdown=e=>{if(!e.isPrimary || pinch || e.button!==0||e.target.closest('button'))return;drag={x:e.clientX,y:e.clientY};map.setPointerCapture(e.pointerId);map.focus({preventScroll:true})};
map.onpointermove=e=>{if(!drag)return;camera.x+=e.clientX-drag.x;camera.y+=e.clientY-drag.y;drag={x:e.clientX,y:e.clientY};transform()};
map.onpointerup=map.onpointercancel=()=>drag=null;
function fingerDistance(touches){
  const [a,b]=touches;return Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
}
map.addEventListener('touchstart',e=>{
  if(e.touches.length!==2)return;
  const distance=fingerDistance(e.touches);
  if(distance>0){drag=null;pinch=distance;e.preventDefault()}
},{passive:false});
map.addEventListener('touchmove',e=>{
  if(!pinch || e.touches.length!==2)return;
  e.preventDefault();
  const [a,b]=e.touches,r=map.getBoundingClientRect();
  const x=(a.clientX+b.clientX)/2-r.left,y=(a.clientY+b.clientY)/2-r.top;
  const distance=fingerDistance(e.touches);
  if(distance===0)return;
  zoom(distance/pinch,x,y);
  pinch=distance;
},{passive:false});
const endPinch=e=>{if(e.touches.length<2)pinch=null};
map.addEventListener('touchend',endPinch);map.addEventListener('touchcancel',endPinch);
map.addEventListener('wheel',e=>{
  if(!e.ctrlKey&&!e.metaKey)return;
  e.preventDefault();
  const r=map.getBoundingClientRect();
  const pixels=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?r.height:1);
  zoom(Math.exp(-pixels*.006),e.clientX-r.left,e.clientY-r.top);
},{passive:false});
const search=$('find'),hits=$('hits');
search.oninput=()=>{const q=search.value.trim().toLowerCase();hits.replaceChildren();hits.hidden=!q;if(!q)return;
  const ids=nodes.map((_,i)=>i).filter(i=>nodes[i][0].toLowerCase().includes(q)||label(i).toLowerCase().includes(q)||meta[i]?.tex?.toLowerCase().includes(q));
  ids.sort((a,b)=>Number(short(b).toLowerCase()===q)-Number(short(a).toLowerCase()===q)||ascending(a,b));
  for(const i of ids.slice(0,25)){const b=btn((meta[i]?.label?meta[i].label+' · ':'')+nodes[i][0],()=>navigate(3,sectionFor(i),i));hits.append(b)}
  if(!ids.length)hits.append(dom('p','','No matching declarations.'));
};
search.onkeydown=e=>{if(e.key==='Escape'){hits.hidden=true;map.focus()}if(e.key==='ArrowDown'){e.preventDefault();hits.querySelector('button')?.focus()}if(e.key==='Enter'&&!hits.hidden){hits.querySelector('button')?.click()}};
document.addEventListener('click',e=>{
  if(!e.target.closest('.search'))hits.hidden=true;
  const entry=e.target.closest('.vocabulary a[href^="#declaration/"]');
  if(entry && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey){
    e.preventDefault();
    const id=byName.get(entry.hash.split('/').pop());
    const topic=state.level>0?overview:maps.find(m=>m.nodes.includes(id)||m.nodes.some(g=>sections[g].nodes.includes(id)))??overview;
    navigate(3,sectionFor(id,topic),id,topic);
    map.scrollIntoView({block:'center'});
  }
});
const dictionary=$('dictionary');
if(dictionary){
  const entries=Array.from(dictionary.querySelectorAll('tbody tr'),row=>[row,(row.textContent+' '+row.dataset.tex).toLowerCase()]);
  $('dictionary-find').addEventListener('input',event=>{
    const query=event.target.value.trim().toLowerCase();
    let matches=0;
    for(const [row,text] of entries){row.hidden=!text.includes(query);if(!row.hidden)matches++}
    $('dictionary-empty').hidden=matches>0;
  });
}
function openDictionary(){
  if(dictionary && location.hash==='#dictionary'){
    dictionary.open=true; dictionary.scrollIntoView(); return true;
  }
  return false;
}
const restore=()=>{if(!openDictionary())readRoute()};
window.addEventListener('popstate',restore);window.addEventListener('hashchange',restore);
let compact=map.clientWidth<560;
new ResizeObserver(()=>{
  const next=map.clientWidth<560;
  if(state && compact!==next){cameras.clear();render()}
  else fit(true);
  compact=next;
}).observe(map);
const p=$('paper');if(edition.paper){p.href=edition.paper;p.hidden=false;p.target='_blank';p.rel='noopener'}
$('edition').textContent=edition.citation+' · '+edition.toolchain+' · '+edition.commit.slice(0,10)+' · '+fmt(nodes.length)+' declarations in '+fmt(modules.length)+' modules. Topic charts place prerequisites above their uses. Dependency paths list the result first. Overview links aggregate shared declarations and witnessed paths. Component sizes count reachable declarations, including the anchor; shared prerequisites count in each component. The declaration map shows direct type and value references within '+edition.modulePrefix+'. Other libraries are counted at the boundary.';
readRoute();
openDictionary();

mountContextButton(() => {
  const row = nodes[state.id];
  return { title: edition.title, term: state.level===0?'Proof atlas':state.level===1?overview.title:label(state.id), glossary: !!edition.dictionary, name: state.level>1?row[0]:null, source: state.level>1?'source/'+row[1]+'.txt':null,
    line: row[5], commit: edition.commit, paper: edition.paper, topicSource: meta[state.id]?.sourceUrl };
});
