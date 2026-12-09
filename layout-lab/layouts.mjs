import {readFileSync,writeFileSync} from 'node:fs';
import {performance} from 'node:perf_hooks';
import vm from 'node:vm';

import cytoscape from 'cytoscape';
import fcose from 'cytoscape-fcose';
import Graph from 'graphology';
import forceAtlas from 'graphology-layout-forceatlas2';
import {forceSimulation,forceManyBody,forceLink,forceCollide,forceX,forceY} from 'd3-force';

const project=process.argv[2] || '.';
const output=project+'/atlas/layouts.js';
const baseline=vm.runInNewContext(readFileSync(project+'/atlas/data.js','utf8')+';window.ATLAS_DATA',{window:{}});
const snap=baseline.snapshots.extended;
const sourceNodes=[...snap.nodes].sort((a,b)=>a.id.localeCompare(b.id,'en'));
const sourceEdges=[...snap.edges].sort((a,b)=>a.id.localeCompare(b.id,'en'));
const groupOf=new Map(snap.analysis.communities.flatMap((group,i)=>group.map(id=>[id,i])));
const degrees=snap.analysis.rawDegree;
const between=snap.analysis.between;
const seed=21737;
const radius=id=>16+Math.min(17,Math.sqrt(degrees[id]||0)*4);
const sizes=Object.fromEntries(sourceNodes.map(n=>[n.id,Math.round(radius(n.id))]));
const rows=()=>sourceNodes.map(n=>({id:n.id,...baseline.layout.galaxy[n.id],r:radius(n.id),group:groupOf.get(n.id)}));
const links=()=>sourceEdges.map(x=>({source:x.source,target:x.target}));
function random() {
  let state=seed;
  return ()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
}
function computeD3(points, forces, count=400) {
  const simulation=forceSimulation(points).stop().randomSource(random()).velocityDecay(.48);
  for(const [key,force] of Object.entries(forces)) simulation.force(key,force);
  simulation.tick(count);
  return points;
}
function records(points){
  return Object.fromEntries(points.map(({id,x,y})=>[id,{x,y}]));
}
function normalized(positions) {
  const entries=Object.entries(positions);
  const cx=entries.reduce((sum,[,p])=>sum+p.x,0)/entries.length;
  const cy=entries.reduce((sum,[,p])=>sum+p.y,0)/entries.length;
  const minX=Math.min(...entries.map(([,p])=>p.x)),maxX=Math.max(...entries.map(([,p])=>p.x));
  const minY=Math.min(...entries.map(([,p])=>p.y)),maxY=Math.max(...entries.map(([,p])=>p.y));
  const scale=Math.min(1450/(maxX-minX||1),1050/(maxY-minY||1));
  return Object.fromEntries(entries.map(([id,p])=>[id,{x:Math.round((p.x-cx)*scale*10)/10,y:Math.round((p.y-cy)*scale*10)/10}]));
}
function settle(layout,padding=14){
  const points=Object.entries(normalized(layout)).map(([id,p])=>({id,...p,oldX:p.x,oldY:p.y}));
  computeD3(points,{
    collision:forceCollide(d=>radius(d.id)*.58+padding).strength(1).iterations(4),
    x:forceX(d=>d.oldX).strength(.10),y:forceY(d=>d.oldY).strength(.10)
  },165);
  return Object.fromEntries(points.map(p=>[p.id,{x:Math.round(p.x*10)/10,y:Math.round(p.y*10)/10}]));
}
function organic(){
  return records(computeD3(rows(),{
    links:forceLink(links()).id(d=>d.id).distance(60).strength(.75),
    charge:forceManyBody().strength(n=>-240-11*Math.sqrt(degrees[n.id])),collision:forceCollide(d=>d.r*.86+5).iterations(3),
    x:forceX(0).strength(.050),y:forceY(0).strength(.056)
  }));
}
function atlas(){
  const graph=new Graph.UndirectedGraph();
  for(const n of rows()) graph.addNode(n.id,{x:n.x/9,y:n.y/9,size:n.r/5});
  for(const edge of sourceEdges) graph.addEdge(edge.source,edge.target,{weight:1});
  forceAtlas.assign(graph,{iterations:850,settings:{
    ...forceAtlas.inferSettings(graph),linLogMode:true,barnesHutOptimize:false,scalingRatio:7.4,
    slowDown:5.5,adjustSizes:true,gravity:1.9,strongGravityMode:false
  }});
  return Object.fromEntries(graph.nodes().map(id=>{
    const {x,y}=graph.getNodeAttributes(id);
    return [id,{x,y}];
  }));
}
function cyLayout(name){
  const engine=cytoscape({
    headless:true,styleEnabled:true, elements: [
      ...rows().map(n=>({data:{id:n.id,s:n.r},position:{x:n.x,y:n.y}})),
      ...sourceEdges.map(e=>({data:{id:e.id,source:e.source,target:e.target}}))
    ],
    style:[{selector:'node',style:{width:'data(s)',height:'data(s)'}}]
  });
  const old=Math.random;Math.random=random();
  try{
    engine.layout({name,randomize:name==='fcose',fit:false,animate:false,quality:'proof',
      packComponents:false,numIter:900,nodeDimensionsIncludeLabels:false,nodeRepulsion:()=>7600,
      idealEdgeLength:()=>72,gravity:.19,gravityRange:2.5}).run();
    return Object.fromEntries(engine.nodes().map(n=>[n.id(),n.position()]));
  }finally{Math.random=old;engine.destroy();}
}
function semantic(){
  const groups=snap.analysis.communities;
  const quotient=new Map();
  for(const e of sourceEdges){
    const [a,b]=[groupOf.get(e.source),groupOf.get(e.target)].sort((x,y)=>x-y);
    if(a===b)continue;
    const key=a+'|'+b;
    if(!quotient.has(key))quotient.set(key,{source:a,target:b,weight:0});
    quotient.get(key).weight++;
  }
  const centers=groups.map((ids,id)=>{
    const ps=ids.map(n=>baseline.layout.galaxy[n]);
    const avg=k=>ps.reduce((sum,p)=>sum+p[k],0)/ps.length;
    return {id,x:avg('x'),y:avg('y'),r:55+Math.sqrt(ids.length)*17};
  });
  computeD3(centers,{
    links:forceLink([...quotient.values()]).id(d=>d.id).distance(e=>235-15*Math.log2(e.weight)).strength(.47),
    charge:forceManyBody().strength(-1900),collision:forceCollide(d=>d.r+32).iterations(4),
    x:forceX(0).strength(.038),y:forceY(0).strength(.041)
  },440);
  const anchors=new Map(centers.map(p=>[p.id,p]));
  const points=rows().map(n=>{
    const c=anchors.get(n.group);
    return {...n,x:c.x+n.x*.10,y:c.y+n.y*.10};
  });
  return records(computeD3(points,{
    links:forceLink(links()).id(d=>d.id).distance(e=>e.source.group===e.target.group?43:108)
      .strength(e=>e.source.group===e.target.group?.80:.30),
    charge:forceManyBody().strength(n=>-139-17*Math.sqrt(degrees[n.id])),
    collision:forceCollide(d=>d.r*.70+8).iterations(4),
    x:forceX(n=>anchors.get(n.group).x).strength(n=>.18-.13*(between[n.id]||0)),
    y:forceY(n=>anchors.get(n.group).y).strength(n=>.18-.13*(between[n.id]||0))
  },470));
}
function measured(layout){
  const ids=Object.keys(layout);
  let min=Infinity,collisions=0,crossings=0;
  const score=id=>layout[id];
  for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++){
    const [a,b]=[score(ids[i]),score(ids[j])];
    const d=Math.hypot(a.x-b.x,a.y-b.y);
    min=Math.min(min,d);
    if(d<(sizes[ids[i]]+sizes[ids[j]])/2)collisions++;
  }
  const turn=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
  for(let i=0;i<sourceEdges.length;i++)for(let j=i+1;j<sourceEdges.length;j++){
    const e=sourceEdges[i],f=sourceEdges[j];
    if(new Set([e.source,e.target,f.source,f.target]).size!==4)continue;
    const [a,b,c,d]=[e.source,e.target,f.source,f.target].map(score);
    if(turn(a,b,c)*turn(a,b,d)<0&&turn(c,d,a)*turn(c,d,b)<0)crossings++;
  }
  return {collisions,minDistance:Math.round(min*10)/10,crossings};
}
cytoscape.use(fcose);
const tests=[
  ['galaxy','D3 Force',organic], ['atlas2','ForceAtlas2',atlas],
  ['fcose','fCoSE',()=>cyLayout('fcose')], ['cose','Cytoscape CoSE',()=>cyLayout('cose')],
  ['cluster','Louvain + D3 Force',semantic]
];
const layouts={},results=[];
for(const [id,name,algorithm] of tests){
  const start=performance.now(),raw=algorithm();
  if(Object.keys(raw).length!==110||Object.values(raw).some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y))) throw Error(name+' did not produce 110 finite points');
  const positions=settle(raw);
  layouts[id]=positions;
  results.push({id,name,ms:Math.round(performance.now()-start),...measured(positions)});
}
const communities=snap.analysis.communities.map((ids,id)=>({
  id,active:ids,
  representatives:[...ids].sort((a,b)=>degrees[b]-degrees[a]||a.localeCompare(b)).slice(0,4)
}));
for (const c of communities) console.log(c.id,c.active.length,c.representatives.join(', '),c.active.join(', '));
console.table(results);
writeFileSync(output,'window.ATLAS_LAYOUTS = '+JSON.stringify({
  positions:{galaxy:layouts.galaxy,cluster:layouts.cluster,intelligence:layouts.atlas2},
  communities,groupOf:Object.fromEntries(groupOf),sizes,results
})+';\n');
writeFileSync(new URL('metrics.json',import.meta.url),JSON.stringify(results,null,2)+'\n');
