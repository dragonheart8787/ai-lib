'use strict';
(() => {
  const DATA=window.ATLAS_DATA;
  const $=id=>document.getElementById(id);
  const GROUPS=new Map(DATA.groups.map(([id,...rest])=>[id,rest]));
  const FAMILIES=new Map(DATA.families.map(([id,...rest])=>[id,rest]));
  const SNAP_NAMES={before:'Original Before',after:'Original After',extended:'Extended V2'};
  const TYPE_DATA=[
    ['公司','#6ac5a3','ellipse','M3 10h10M5 13V7m3 6V7m3 6V7M4 6l4-3 4 3'],
    ['模型','#94abf0','round-rectangle','M5 5h6v6H5zM8 2v3m0 6v3m-6-6h3m6 0h3'],
    ['技術','#80c6d5','diamond','M4 8h8M8 4v8m-3-1 6-6'],
    ['硬體','#eec18a','hexagon','M5 5h6v6H5zM2 6h3m6 0h3M2 10h3m6 0h3'],
    ['軟體工具','#e6a0b4','round-pentagon','M6 5 3 8l3 3m4-6 3 3-3 3'],
    ['雲端服務','#9cbef0','barrel','M4 10a2 2 0 1 1 1-4 3 3 0 0 1 5 0 2 2 0 1 1 0 4z'],
    ['Agent研究','#b3d591','round-triangle','M8 2v4m0 0a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm-2 4h.01m4 0h.01'],
    ['研究','#e2cf87','round-diamond','M5 4h6v8H5zM6 7h4M6 9h4']
  ];
  const TYPES=Object.fromEntries(TYPE_DATA.map(([id,color,shape,path])=>{
    const icon='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><path d="'+path+'" stroke="#202837" stroke-width="1.35" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>');
    return [id,{color,shape,icon}];
  }));
  const DESIGNS=window.ATLAS_LAYOUTS;
  const COMMUNITY_NAMES=[
    ['模型架構與推論','#abb9eb'],['GPU 與雲端算力','#8fc7be'],['代理與工具協定','#d5b6d7'],
    ['基礎模型與部署','#a5bedb'],['檢索與生成','#e2c785'],['DeepSeek 模型','#e4a99b'],
    ['開源訓練工具','#a9c2a1'],['Google 模型與雲端','#aeb9e5'],['晶片與先進封裝','#e1b18f']
  ];
  const VIEWS={
    cluster:['語意社群','依 V2 的 Louvain 社群辨識知識群落'],
    galaxy:['自然星系','沿真實連線探索整體網路'],
    intelligence:['橋接網路','突出跨社群的關係與橋接實體'],
    hierarchy:['技術堆疊','按實體角色分層'],
    timeline:['時間軸','已記載的研究與產品時間'],
    focus:['鄰居探索','每一圈代表一階實際連線'],
    path:['關係路徑','點選關係標籤可查閱證據'],
    comparison:['版本比較','兩個版本共用固定座標']
  };
  const STORIES={
    rag:{title:'原始 RAG 的檢索與生成',a:'BART',b:'Dense Passage Retrieval',kind:'shortest',meaning:'同一套 RAG 系統分別連到檢索器與生成器。'},
    cache:{title:'Llama 3 與 V3 的快取路徑',a:'Llama 3',b:'DeepSeek-V3',kind:'shortest',meaning:'兩個模型都能沿各自的注意力設計追到同一個 KV Cache 問題。'},
    bedrock:{title:'Bedrock 的共同模型入口',a:'Claude 3',b:'Llama 3',kind:'common',meaning:'在兩份 2024 年公告中查到具體上架型號。'},
    infra:{title:'AWS 的 Trainium2 與 EC2',a:'AWS',b:'Trainium2',kind:'common',meaning:'Amazon EC2 Trn2 將自研加速器與託管服務連在一起。'}
  };
  const query=new URLSearchParams(location.search);
  const candidateDataset=Object.hasOwn(SNAP_NAMES,query.get('snapshot')) ? query.get('snapshot') : 'extended';
  const queryView=query.get('view');
  const state={
    dataset:candidateDataset,view:Object.hasOwn(VIEWS,queryView)?queryView:'cluster',selected:null,edge:null,tab:'details',
    types:new Set(),groups:new Set(),families:new Set(),relation:'',depth:1,edgeLabels:false,
    source:query.get('from')||'',target:query.get('to')||'',direction:query.get('direction')==='directed'?'directed':'either',
    pathKind:query.get('kind')==='common'?'common':'shortest',path:null,
    compareLeft:Object.hasOwn(SNAP_NAMES,query.get('base'))?query.get('base'):'after',
    compareRight:Object.hasOwn(SNAP_NAMES,query.get('against'))?query.get('against'):'extended',
    diff:new Set(['added','removed','same']),history:[],cursor:-1,metric:'degree',analytic:null,
    left:false,right:false,mobile:null,context:query.get('context')==='1',presentation:false,story:null,searchActive:0
  };
  const mobile=matchMedia('(max-width: 920px)');
  const panel=$('panel');
  const NODES=Object.fromEntries(Object.entries(DATA.snapshots).map(([key,s])=>[key,new Map(s.nodes.map(n=>[n.id,n]))]));
  const EDS=Object.fromEntries(Object.entries(DATA.snapshots).map(([key,s])=>[key,new Map(s.edges.map(e=>[e.id,e]))]));
  const searchable=new Map();
  let drawn,toastTimer;
  let searchNotes=[];
  const graph=new AtlasGraph({
    engine:$('cy'),stage:$('stage'),labels:$('label-layer'),regions:$('region-layer'),contours:$('contour-layer'),map:$('minimap'),
    types:TYPES,groups:GROUPS,families:FAMILIES,onNode:id=>selectNode(id,{open:mobile.matches}),onEdge:id=>selectEdge(id),
    onBlank:()=>{if(state.view!=='path'&&state.view!=='focus')clearSelection();},onView:(relative,level)=>{$('zoom-scale').textContent=level+' · '+Math.round(relative*100)+'%';}
  });

  function element(tag,text,klass) {
    const node=document.createElement(tag);
    if(text!==undefined)node.textContent=text;
    if(klass)node.className=klass;
    return node;
  }
  function button(text,fn,klass) {
    const item=element('button',text,klass);
    item.type='button';
    item.addEventListener('click',fn);
    return item;
  }
  function option(value,label=value) {return new Option(label,value);}
  function withControl(label,input){
    const node=element('label');node.append(label,input);return node;
  }
  function makeSelect(name,choices,value,change) {
    const item=element('select');item.setAttribute('aria-label',name);
    for(const [id,caption] of choices) item.add(option(id,caption));
    item.value=value;
    item.addEventListener('change',()=>change(item.value));
    return item;
  }
  function notify(message) {
    const el=$('toast');
    el.hidden=false;el.textContent=message;clearTimeout(toastTimer);
    toastTimer=setTimeout(()=>{el.hidden=true;},2500);
  }
  function hashLink() {
    const p=new URLSearchParams();
    if(state.dataset!=='extended')p.set('snapshot',state.dataset);
    if(state.view!=='cluster')p.set('view',state.view);
    if(state.selected)p.set('node',state.selected);
    if(state.view==='path'){
      if(state.source)p.set('from',state.source);
      if(state.target)p.set('to',state.target);
      if(state.direction==='directed')p.set('direction','directed');
      if(state.pathKind==='common')p.set('kind','common');
      if(state.context)p.set('context','1');
    }
    if(state.view==='comparison'){
      p.set('base',state.compareLeft);
      p.set('against',state.compareRight);
    }
    return p.toString()?'?'+p.toString():'';
  }
  function pushURL(){
    if(location.protocol==='file:')return;
    try{history.replaceState(null,'',location.pathname+hashLink());}catch{}
  }
  async function share() {
    const url='https://dragonheart8787.github.io/ai-lib/'+hashLink();
    try{
      await navigator.clipboard.writeText(url);
      notify('已複製視圖網址');
    }catch{
      openPanel(true);
      panel.prepend(element('p','可複製以下網址分享目前視圖。'));
      const field=element('input');
      field.className='share-field';field.value=url;field.readOnly=true;field.setAttribute('aria-label','分享網址');
      panel.prepend(field);field.select();
    }
  }
  function showPanels() {
    const ws=$('workspace');
    ws.classList.toggle('left-closed',!state.left);
    ws.classList.toggle('right-closed',!state.right);
    ws.classList.toggle('mobile-left',state.mobile==='left');
    ws.classList.toggle('mobile-right',state.mobile==='right');
    $('left-toggle').setAttribute('aria-expanded',String(mobile.matches?state.mobile==='left':state.left));
    $('right-toggle').setAttribute('aria-expanded',String(mobile.matches?state.mobile==='right':state.right));
    $('scrim').hidden=!mobile.matches||!state.mobile;
  }
  function openPanel(force=false) {
    if(mobile.matches) {
      if(force) state.mobile='right';
      else if(state.mobile==='left')state.mobile=null;
    } else state.right=true;
    showPanels();
  }
  function changePanel(id) {
    if(mobile.matches)state.mobile=state.mobile===id?null:id;
    else state[id]=!state[id];
    showPanels();
  }
  function closePanel(id) {
    if(mobile.matches)state.mobile=null;
    else state[id]=false;
    showPanels();
  }
  function changeTheme(value) {
    document.documentElement.dataset.theme=value;
    try{localStorage.setItem('atlas-theme',value);}catch{}
    graph.theme();
    $('theme').setAttribute('aria-pressed',String(value==='light'));
  }
  function selectedSnapshot(){return DATA.snapshots[state.dataset];}
  function infoNode(id) {
    return state.view==='comparison'?
      (NODES[state.compareRight].get(id)||NODES[state.compareLeft].get(id)):NODES[state.dataset].get(id);
  }
  function clearFilters({render=true}={}) {
    state.types.clear();state.groups.clear();state.families.clear();state.relation='';
    if(render){renderFilters();refresh({fit:true});}
  }
  function selectSnapshot(key) {
    if(key===state.dataset)return;
    state.dataset=key;state.selected=null;state.edge=null;state.analytic=null;state.path=null;
    state.history=[];state.cursor=-1;
    state.source='';state.target='';state.context=false;state.story=null;
    clearFilters({render:false});
    renderFilters();
    refresh({fit:true,reposition:true});
  }
  function matches(n) {
    return (!state.types.size||state.types.has(n.type))&&(!state.groups.size||state.groups.has(n.group));
  }
  function directedEdges(rows) {
    const result=[];
    for(const row of rows){
      const evidence=row.evidence.filter(e=>(!state.families.size||state.families.has(e.family))&&(!state.relation||state.relation===e.relation));
      if(evidence.length)result.push({...row,evidence});
    }
    return result;
  }
  function sets(rows) {
    return new Set(rows.map(e=>e.id));
  }
  function modelData() {
    const snap=selectedSnapshot();
    let notes=snap.nodes,edges=snap.edges,degrees=snap.analysis.rawDegree;
    if(state.view==='comparison'){
      const base=DATA.snapshots[state.compareLeft],target=DATA.snapshots[state.compareRight];
      const classify=(id,left,right)=>left.has(id)?(right.has(id)?'same':'removed'):'added';
      const from=NODES[state.compareLeft],to=NODES[state.compareRight];
      const left=EDS[state.compareLeft],right=EDS[state.compareRight];
      notes=[...new Map([...from,...to]).values()].map(x=>({...x,delta:classify(x.id,from,to)}));
      edges=[...new Map([...left,...right]).values()].map(x=>({...x,delta:classify(x.id,left,right)}));
      if(!state.diff.has('same')){
        const incident=new Set(edges.filter(e=>state.diff.has(e.delta)).flatMap(e=>[e.source,e.target]));
        notes=notes.filter(n=>state.diff.has(n.delta)||incident.has(n.id));
      } else notes=notes.filter(n=>state.diff.has(n.delta));
      edges=edges.filter(e=>state.diff.has(e.delta));
      degrees={...base.analysis.rawDegree,...target.analysis.rawDegree};
    }
    notes=notes.filter(matches);
    const visible=new Set(notes.map(n=>n.id));
    edges=directedEdges(edges.filter(e=>visible.has(e.source)&&visible.has(e.target)));
    return {notes,edges,degrees,visible};
  }
  function adjacency(notes,edges,directed=false) {
    const neighbors=new Map(notes.map(n=>[n.id,new Map()]));
    for(const e of edges){
      if(directed){
        for(const a of e.evidence)neighbors.get(a.origin).set(a.target,e.id);
      } else {
        neighbors.get(e.source).set(e.target,e.id);
        neighbors.get(e.target).set(e.source,e.id);
      }
    }
    return neighbors;
  }
  function ring(neighbors,start,depth) {
    const layers=new Map([[start,0]]),queue=[start];
    for(let i=0;i<queue.length;i++){
      const node=queue[i],level=layers.get(node);
      if(level===depth)continue;
      for(const id of [...(neighbors.get(node)?.keys()||[])].sort()){
        if(!layers.has(id)){layers.set(id,level+1);queue.push(id);}
      }
    }
    return layers;
  }
  function ringPositions(layers) {
    const rows=[[],[],[],[]];
    for(const [id,depth] of layers) rows[depth].push(id);
    const result={};
    for(const [depth,ids] of rows.entries()){
      for(const [i,id] of ids.entries()){
        const radius=depth*147,angle=i*2*Math.PI/ids.length + depth*.28;
        result[id]={x:Math.cos(angle)*radius,y:Math.sin(angle)*radius*.82};
      }
    }
    return result;
  }
  function findPath(data) {
    const a=state.source,b=state.target;
    if(!a||!b||a===b) return {nodes:[],edges:[],message:'請選擇兩個不同的節點。'};
    if(!data.visible.has(a)||!data.visible.has(b))return {nodes:[],edges:[],message:'端點在目前版本或篩選結果中不可用。'};
    const graph=adjacency(data.notes,data.edges,state.direction==='directed'&&state.pathKind==='shortest');
    if(state.pathKind==='common'){
      const shared=[...graph.get(a).keys()].filter(n=>graph.get(b).has(n)).sort();
      return {nodes:shared.length?[a,...shared,b]:[], edges:shared.flatMap(n=>[graph.get(a).get(n),graph.get(b).get(n)]), shared,
        message:shared.length?shared.length+' 個共同鄰居':'在目前篩選下沒有共同鄰居。'};
    }
    const previous=new Map([[a,null]]),queue=[a];
    for(let i=0;i<queue.length;i++){
      const node=queue[i];
      if(node===b)break;
      for(const [next,edge] of [...graph.get(node)].sort(([x],[y])=>x.localeCompare(y))){
        if(!previous.has(next)){previous.set(next,{node,edge});queue.push(next);}
      }
    }
    if(!previous.has(b))return {nodes:[],edges:[],message:'在目前方向與篩選下找不到路徑。'};
    const nodes=[b],edges=[];
    for(let step=previous.get(b);step;step=previous.get(step.node)){
      nodes.unshift(step.node);edges.unshift(step.edge);
    }
    return {nodes,edges,message:edges.length+' 條關係'};
  }
  function routePositions(path, neighbors, degrees) {
    const ids=path.nodes;
    const vertical=innerWidth<650;
    const coords={};
    const stride=vertical?94:166;
    const put=(id,lateral,offset)=>{coords[id]=vertical?{x:offset,y:lateral}:{x:lateral,y:offset};};
    if(path.shared){
      put(ids[0],0,0);put(ids.at(-1),stride*2,0);
      path.shared.forEach((n,i)=>put(n,stride,(i-(path.shared.length-1)/2)*(vertical?146:92)));
    }else ids.forEach((id,i)=>put(id,i*stride,0));
    if(state.context){
      const pairs=ids.map(id=>[id,[...(neighbors.get(id)?.keys()||[])]
        .filter(other=>!coords[other]).sort((a,b)=>degrees[b]-degrees[a]||a.localeCompare(b)).slice(0,2)]);
      pairs.forEach(([id,others],i)=>others.forEach((other,j)=>{
        if(coords[other])return;
        const p=coords[id],side=(i+j)%2?1:-1;
        put(other,(vertical?p.y:p.x)+(j?19:-15),(vertical?p.x:p.y)+side*(vertical?113:87));
      }));
    }
    return coords;
  }
  function naturalPositions(layout){
    const positions=DESIGNS.positions[layout==='comparison'?'cluster':layout];
    const portrait=matchMedia('(orientation: portrait)').matches;
    return Object.fromEntries(Object.entries(positions).map(([id,p])=>[
      id,portrait?{x:-p.y,y:p.x}:{x:p.x*1.12,y:p.y}
    ]));
  }
  function viewData(raw) {
    const layout=['galaxy','intelligence','hierarchy','comparison'].includes(state.view)?state.view:'cluster';
    let positions=layout==='hierarchy'?DATA.layout.hierarchy:naturalPositions(layout);
    let notes=raw.notes,edges=raw.edges;
    let regions=layout==='hierarchy'?DATA.tiers.map((label,i)=>({
      ...DATA.layout.tiers[i],short:label,label,color:DATA.groups[i][3],count:notes.filter(n=>n.tier===i).length
    })):[];
    const showCommunities=['cluster','comparison','intelligence'].includes(state.view);
    const communities=showCommunities?DESIGNS.communities.map(({id,active})=>({
      id,ids:active,label:COMMUNITY_NAMES[id][0],color:COMMUNITY_NAMES[id][1]
    })):[];
    const between=selectedSnapshot().analysis.between;
    let hotNodes=new Set(),hotEdges=new Set(),primaryPath=new Set(),midpoints=new Set();
    const neighbors=adjacency(notes,edges);
    if(state.view==='focus'&&state.selected&&raw.visible.has(state.selected)){
      const layers=ring(neighbors,state.selected,state.depth);
      notes=notes.filter(n=>layers.has(n.id));
      edges=edges.filter(e=>layers.has(e.source)&&layers.has(e.target));
      positions=ringPositions(layers);regions=[];
      hotNodes=new Set(layers.keys());hotEdges=sets(edges);
    }else if(state.view==='path'&&state.path?.nodes.length){
      primaryPath=new Set(state.path.nodes);hotNodes=primaryPath;hotEdges=new Set(state.path.edges);
      if(state.path.shared)midpoints=new Set(state.path.shared);
      else if(state.path.nodes.length>2&&state.path.nodes.length%2===1)midpoints.add(state.path.nodes[(state.path.nodes.length-1)/2]);
      positions=routePositions(state.path,neighbors,raw.degrees);regions=[];
      notes=notes.filter(n=>Object.hasOwn(positions,n.id));
      edges=edges.filter(e=>hotEdges.has(e.id)||(state.context&&Object.hasOwn(positions,e.source)&&Object.hasOwn(positions,e.target)));
    }else if(state.analytic){
      hotNodes=new Set(state.analytic.nodes);
      hotEdges=new Set(state.analytic.edges||edges.filter(e=>hotNodes.has(e.source)&&hotNodes.has(e.target)).map(e=>e.id));
    }else if(state.edge){
      const current=edges.find(e=>e.id===state.edge);
      if(current){hotNodes=new Set([current.source,current.target]);hotEdges.add(current.id);}
    }else if(state.selected&&raw.visible.has(state.selected)){
      hotNodes=new Set([state.selected,...(neighbors.get(state.selected)?.keys()||[])]);
      hotEdges=new Set(neighbors.get(state.selected)?.values()||[]);
    }
    return {
      nodes:notes,edges,positions,regions,communities,layout:state.view,between,primaryPath,midpoints,
      frame:(!state.types.size&&!state.groups.size&&!state.families.size&&!state.relation)&&
        (state.view==='comparison'||(state.view==='cluster'&&state.dataset!=='extended'))
        ? DATA.snapshots[state.view==='comparison'&&[state.compareLeft,state.compareRight].includes('extended')?'extended':'after'].nodes
          .map(node=>positions[node.id]) : [],
      visible:raw.visible,degrees:raw.degrees,selected:state.selected,edgeSelected:state.edge,hotNodes,hotEdges,
      groups:new Map(notes.map(n=>[n.id,layout==='hierarchy'?n.tier:DESIGNS.groupOf[n.id]])),
      control:['focus','path','comparison'].includes(state.view),edgeLabels:state.edgeLabels,pathVertical:innerWidth<650
    };
  }
  function renderFilters() {
    const sample=state.view==='comparison'?DATA.snapshots[state.compareRight]:selectedSnapshot();
    const countBy=(key)=>sample.nodes.reduce((m,n)=>(m.set(n[key],(m.get(n[key])||0)+1),m),new Map());
    const typeCounts=countBy('type'), groupCounts=countBy('group');
    const familyCounts=new Map();
    for(const e of sample.edges)for(const f of e.families)familyCounts.set(f,(familyCounts.get(f)||0)+1);
    const fill=(id,definitions,counts,selection)=>{
      const root=$(id);root.replaceChildren();
      for(const [value,label,color] of definitions){
        const input=element('input');input.type='checkbox';input.checked=selection.has(value);input.value=value;
        input.addEventListener('change',()=>{
          if(input.checked)selection.add(value);else selection.delete(value);
          filterCounts();if(state.view==='path'&&state.path)state.path=findPath(modelData());
          refresh({fit:true,renderControls:false});if($('search').value)search();
        });
        const row=element('label'),swatch=element('span','','swatch');
        swatch.style.setProperty('--swatch',color);
        row.append(input,swatch,element('span',label),element('span',String(counts.get(value)||0),'count'));
        root.append(row);
      }
    };
    fill('type-filters',TYPE_DATA.map(([id,color])=>[id,id,color]),typeCounts,state.types);
    fill('group-filters',DATA.groups.map(([id,label,short,color])=>[id,short,color]),groupCounts,state.groups);
    fill('family-filters',DATA.families,familyCounts,state.families);
    const all=[...new Set(sample.edges.flatMap(e=>e.evidence.map(x=>x.relation)))].sort((a,b)=>a.localeCompare(b,'zh-Hant'));
    const exact=$('exact-edge');exact.replaceChildren(option('','所有關係'),...all.map(x=>option(x)));
    exact.value=state.relation;if(!exact.value)state.relation='';
    for(const [key,story] of Object.entries(STORIES)){
      document.querySelector(`[data-story="${key}"]`).hidden=!NODES[state.dataset].has(story.a)||!NODES[state.dataset].has(story.b);
    }
    filterCounts();
  }
  function filterCounts(){
    for(const [k,v] of [['type',state.types],['group',state.groups],['family',state.families]]) $(k+'-count').textContent=v.size?String(v.size)+' 已選':'';
  }
  function search() {
    const field=$('search'), term=field.value.toLocaleLowerCase().trim();
    const box=$('search-results');box.replaceChildren();
    box.hidden=!term;
    if(!term)return;
    const words=term.split(/\s+/u);
    const found=searchNotes.map(n=>{
      // Compare can clone rows, and a historic note can have different text.
      let entry=searchable.get(n.markdown);
      if(!entry){
        entry={name:[n.id,n.label,...n.aliases].join(' ').toLocaleLowerCase(),full:n.markdown.toLocaleLowerCase()};
        searchable.set(n.markdown,entry);
      }
      const {name,full}=entry;
      const score=words.every(w=>full.includes(w)||name.includes(w))?(name.startsWith(term)?4:name.includes(term)?3:1):0;
      return {n,score};
    }).filter(x=>x.score).sort((a,b)=>b.score-a.score||a.n.id.localeCompare(b.n.id)).slice(0,14);
    state.searchActive=Math.min(state.searchActive,Math.max(0,found.length-1));
    for(const [i,{n}] of found.entries()){
      const item=button(n.id,()=>{box.hidden=true;toggleSearch(false);selectNode(n.id,{open:true,center:true});});
      item.classList.toggle('active',i===state.searchActive);
      item.append(element('small',n.type+' · '+GROUPS.get(n.group)[1]));
      box.append(item);
    }
    if(!found.length)box.append(element('div','目前篩選找不到符合的筆記。','no-results'));
  }
  function navigateSearch(step) {
    const items=[...$('search-results').querySelectorAll('button')];
    if(items.length){
      state.searchActive=(state.searchActive+step+items.length)%items.length;
      items.forEach((item,i)=>item.classList.toggle('active',i===state.searchActive));
      items[state.searchActive].scrollIntoView({block:'nearest'});
    }
  }
  function view(newView) {
    if(!Object.hasOwn(VIEWS,newView))return;
    const prior=state.view;
    state.view=newView;
    state.analytic=null;
    if(newView==='focus'||newView==='comparison'||newView==='path')state.edge=null;
    if(newView==='path'&&state.source&&state.target)state.path=findPath(modelData());
    if(newView==='comparison'||prior==='comparison')renderFilters();
    refresh({fit:true,reposition:true});
  }
  function reset() {
    clearFilters({render:false});
    state.selected=null;state.edge=null;state.analytic=null;state.path=null;state.story=null;state.tab='details';
    state.source='';state.target='';state.context=false;
    if(state.view==='comparison'){state.diff=new Set(['added','removed','same']);}
    $('search').value='';$('search-results').hidden=true;
    view('cluster');
    renderFilters();
  }
  function clearSelection(){
    if(!state.selected&&!state.edge&&!state.analytic)return;
    state.selected=null;state.edge=null;state.analytic=null;
    refresh({renderControls:false});
  }
  function rememberNode(id){
    if(state.history[state.cursor]===id)return;
    state.history=state.history.slice(0,state.cursor+1);
    state.history.push(id);
    if(state.history.length>80)state.history.shift();
    state.cursor=state.history.length-1;
  }
  function selectNode(id,{open=false,center=false,track=true}={}){
    if(!infoNode(id))return;
    if(state.view==='path'&&!drawn.nodes.some(node=>node.id===id)){state.view='cluster';state.path=null;refresh({fit:true,reposition:true});}
    state.selected=id;state.edge=null;state.analytic=null;state.tab='details';
    if(track)rememberNode(id);
    openPanel(true);
    refresh({fit:state.view==='focus',reposition:state.view==='focus',renderControls:state.view==='focus'});
    if(center)graph.center(id);
  }
  function selectEdge(id){
    if(!drawn?.edges.some(e=>e.id===id))return;
    state.edge=id;state.selected=null;state.analytic=null;state.tab='details';
    openPanel(true);refresh({renderControls:false});
  }
  function navigateNode(delta){
    const next=state.cursor+delta;
    if(next<0||next>=state.history.length)return;
    state.cursor=next;
    selectNode(state.history[next],{track:false,center:true,open:true});
  }
  function runStory(key) {
    const story=STORIES[key];
    if(!NODES[state.dataset].has(story.a)||!NODES[state.dataset].has(story.b))return;
    clearFilters({render:false});renderFilters();
    state.source=story.a;state.target=story.b;state.story=story;
    state.pathKind=story.kind;state.direction='either';state.tab='details';
    if(mobile.matches)state.mobile=null;
    showPanels();
    view('path');
  }
  function controls() {
    const root=$('mode-controls');
    root.replaceChildren();
    root.hidden=!['focus','path','comparison'].includes(state.view);
    if(root.hidden)return;
    const options=[['','選擇節點'],...selectedSnapshot().nodes.map(n=>[n.id,n.id]).sort((a,b)=>a[0].localeCompare(b[0]))];
    if(state.view==='focus'){
      const start=makeSelect('聚焦節點',options,state.selected||'',id=>{
        if(id)selectNode(id,{center:false});
        else {state.selected=null;refresh({fit:true,reposition:true});}
      });
      const depth=makeSelect('鄰居深度',[[1,'一階'],[2,'二階'],[3,'三階']],state.depth,value=>{
        state.depth=Number(value);refresh({fit:true,reposition:true,renderControls:false});
      });
      root.append(withControl('中心',start),withControl('鄰居',depth));
    }
    if(state.view==='path'){
      const choose=(label,key)=>withControl(label,makeSelect(label,options,state[key],value=>{
        state[key]=value;state.path=null;state.story=null;pushURL();
      }));
      const directions=[['either','雙向閱讀'],['directed','依證據方向']];
      const direction=makeSelect('路徑方向',directions,state.direction,value=>{state.direction=value;state.path=null;state.story=null;pushURL();});
      const run=(kind)=>{state.pathKind=kind;state.path=findPath(modelData());state.tab='details';state.selected=null;state.edge=null;
        if(!state.path.nodes.length)notify(state.path.message);
        refresh({fit:true,reposition:true,renderControls:false});};
      const expand=button('周圍網路',()=>{
        state.context=!state.context;expand.setAttribute('aria-pressed',String(state.context));
        refresh({fit:true,reposition:true,renderControls:false});
      });
      expand.setAttribute('aria-pressed',String(state.context));
      root.append(choose('起點','source'),choose('終點','target'),withControl('方向',direction),
        button('最短路徑',()=>run('shortest'),'primary'),button('共同鄰居',()=>run('common')),expand);
    }
    if(state.view==='comparison'){
      const choices=Object.entries(SNAP_NAMES);
      const pick=(caption,key)=>withControl(caption,makeSelect(caption,choices,state[key],value=>{
        state[key]=value;state.selected=null;state.edge=null;renderFilters();refresh({fit:true,reposition:true});
      }));
      root.append(pick('基準','compareLeft'),pick('對照','compareRight'));
      for(const [id,label] of [['added','新增'],['removed','移除'],['same','沿用']]){
        const checkbox=element('input');checkbox.type='checkbox';checkbox.checked=state.diff.has(id);
        checkbox.addEventListener('change',()=>{
          if(checkbox.checked)state.diff.add(id);else state.diff.delete(id);
          refresh({renderControls:false});
        });
        root.append(withControl(label,checkbox));
      }
    }
  }
  function timeline(notes) {
    const root=$('timeline');root.replaceChildren();
    const dated=notes.filter(n=>/^\d{4}(?:-\d\d-\d\d)?$/.test(n.period));
    dated.sort((a,b)=>b.period.localeCompare(a.period)||a.id.localeCompare(b.id));
    root.append(element('p','日期是筆記記載的發表或事件。未指定日期的節點 '+(notes.length-dated.length)+' 篇。','timeline-note'));
    let current='';
    for(const row of dated){
      const year=row.period.slice(0,4);
      if(year!==current){current=year;root.append(element('h3',year));}
      const item=button('',()=>selectNode(row.id,{open:true}),'timeline-row');
      const date=element('time',row.period);date.dateTime=row.period;
      item.append(date,element('strong',row.id),element('small',row.type));
      root.append(item);
    }
  }
  function title(kind,text,desc){
    panel.replaceChildren(element('div',kind,'kicker'),element('h2',text));
    if(desc)panel.append(element('p',desc,'intro'));
    panel.scrollTop=0;
  }
  function metrics(items){
    const row=element('div',undefined,'metrics');
    for(const [label,value] of items){
      const card=element('div',undefined,'metric');
      card.append(element('strong',String(value)),element('small',label));
      row.append(card);
    }
    return row;
  }
  function actionRow(items){
    const row=element('div',undefined,'panel-actions');
    for(const [label,fn,style] of items)row.append(button(label,fn,'panel-button'+(style?' '+style:'')));
    return row;
  }
  function row(title,caption,fn,bar) {
    const item=button('',fn,'list-row');
    const label=element('span',title);
    if(bar!==undefined) {
      const line=element('span',undefined,'rank-bar');
      line.style.width=Math.max(4,Math.min(100,bar))+'%';label.append(line);
    }
    item.append(label,element('small',String(caption)));
    return item;
  }
  function sources(keys, inventory) {
    const block=element('div');
    for(const key of keys){
      const source=inventory[key];
      if(!source)continue;
      const item=element('div',undefined,'source-row');
      const link=element('a',source.title);link.target='_blank';link.rel='noopener noreferrer';link.href=source.url;
      item.append(link,element('small',(source.published?source.published+' · ':'')+source.locator+' · '+source.file));
      block.append(item);
    }
    return block;
  }
  function dataSource(){return state.view==='comparison'?{...DATA.snapshots[state.compareLeft].sources,...DATA.snapshots[state.compareRight].sources}:selectedSnapshot().sources;}
  function nodePanel(id,n){
    title(n.type+' · '+GROUPS.get(n.group)[1],n.id,n.summary);
    const graphMetrics=selectedSnapshot().analysis;
    const period=n.period?' · 時間 '+n.period:'';
    panel.append(element('p','查證 '+n.reviewed+period+(n.aliases.length?' · '+n.aliases.join('、'):''),'meta'));
    const pinLabel=graph.pins.has(id)?'解除固定':'固定節點';
    panel.append(actionRow([
      ['聚焦鄰居',()=>view('focus'),'primary'],
      [pinLabel,()=>{
        const locked=graph.pin(id);
        notify(locked===null?'請先切換到包含這個節點的圖譜':locked?'節點已固定':'已解除固定');
        nodePanel(id,n);
      }],
      ['Markdown',()=>download(id+'.md',n.markdown,'text/markdown')],
      ['設為起點',()=>{state.source=id;state.path=null;state.story=null;view('path');}]
    ]));
    if(state.view!=='comparison'&&graphMetrics.rawDegree[id]!==undefined)panel.append(metrics([
      ['度數',graphMetrics.rawDegree[id]],['中介中心性',graphMetrics.between[id].toFixed(3)],['PageRank',graphMetrics.rank[id].toFixed(3)]
    ]));
    panel.append(element('p',n.path,'meta'),element('h3','直接關係'));
    const related=drawn.edges.filter(e=>e.source===id||e.target===id);
    if(!related.length)panel.append(element('p','目前篩選或視圖沒有顯示直接連線。'));
    for(const edge of related){
      const other=edge.source===id?edge.target:edge.source;
      const out=edge.evidence.some(e=>e.origin===id);
      panel.append(row((out?'→ ':'← ')+other,edge.evidence[0].relation,()=>selectEdge(edge.id)));
    }
    panel.append(element('h3','原始來源'),sources(n.sourceIds,dataSource()));
    const detail=element('details');detail.append(element('summary','原始 Markdown'),element('pre',n.markdown));panel.append(detail);
  }
  function edgePanel(edge){
    title('關係證據',edge.evidence[0].origin+' → '+edge.evidence[0].target);
    for(const e of edge.evidence){
      const item=element('section',undefined,'evidence');
      item.style.setProperty('--signal',FAMILIES.get(e.family)[1]);
      item.append(element('strong',e.relation),element('p',e.origin+' → '+e.target),element('p',e.text),
        element('p','查證 '+e.checked+' · '+e.note,'meta'),
        sources(e.sourceIds,dataSource()));
      panel.append(item);
    }
    panel.append(actionRow([[edge.source,()=>selectNode(edge.source,{open:true,center:true})],[edge.target,()=>selectNode(edge.target,{open:true,center:true})]]));
  }
  function routePanel(){
    const path=state.path;
    const directed=state.direction==='directed'&&state.pathKind==='shortest';
    const caption=state.pathKind==='common'?'共同鄰居':directed?'有向閱讀':'雙向閱讀';
    title(caption,state.story?.title||(state.source&&state.target?state.source+' ↔ '+state.target:'關係路徑'),path?.message||'選擇起點與終點，執行路徑查詢。');
    if(state.story)panel.append(element('p',state.story.meaning));
    if(!path?.nodes.length)return;
    if(!path.shared)panel.append(element('p',path.nodes.join(directed?' → ':' ↔ '),'intro'));
    else panel.append(element('p',path.shared.join('、'),'intro'));
    for(const id of [...new Set(path.edges)]){
      const e=drawn.edges.find(edge=>edge.id===id);
      if(e){
        const direction=e.evidence[0];
        panel.append(row(direction.origin+' → '+direction.target,direction.relation,()=>selectEdge(e.id)));
      }
    }
    panel.append(element('p','點選關係可查證 Markdown 原段落和原始文件。'));
  }
  function comparePanel() {
    const a=DATA.snapshots[state.compareLeft],b=DATA.snapshots[state.compareRight];
    const left=NODES[state.compareLeft],right=NODES[state.compareRight];
    const edgesLeft=EDS[state.compareLeft],edgesRight=EDS[state.compareRight];
    const added=b.nodes.filter(n=>!left.has(n.id)),removed=a.nodes.filter(n=>!right.has(n.id));
    const modified=b.nodes.filter(n=>left.has(n.id)&&left.get(n.id).hash!==n.hash);
    const addE=b.edges.filter(e=>!edgesLeft.has(e.id)),rmE=a.edges.filter(e=>!edgesRight.has(e.id));
    title('快照差異',SNAP_NAMES[state.compareLeft]+' → '+SNAP_NAMES[state.compareRight],
          '兩版使用相同座標。綠色標記新增，紅色標記移除。');
    panel.append(metrics([['新增節點',added.length],['新增關係',addE.length],['更新筆記',modified.length]]),
      element('p','移除 '+removed.length+' 個節點及 '+rmE.length+' 條關係。'));
    for(const [label,nodes] of [['新增',added],['移除',removed],['更新筆記',modified]]){
      if(!nodes.length)continue;
      const detail=element('details');detail.open=label==='新增';
      detail.append(element('summary',label+'（'+nodes.length+'）'));
      for(const n of nodes)detail.append(row(n.id,n.type,()=>selectNode(n.id,{center:true,open:true})));
      panel.append(detail);
    }
    for(const [label,edges] of [['新增關係',addE],['移除關係',rmE]]){
      if(!edges.length)continue;
      const detail=element('details');detail.append(element('summary',label+'（'+edges.length+'）'));
      for(const e of edges)detail.append(row(e.evidence[0].origin+' → '+e.evidence[0].target,e.evidence[0].relation,()=>selectEdge(e.id)));
      panel.append(detail);
    }
  }
  const METRICS=[
    ['degree','Degree Centrality','以直接鄰居數除以快照內可連接的節點數。'],
    ['between','Betweenness Centrality','計算節點出現在多少比例的無向最短路徑。'],
    ['rank','PageRank','按證據箭頭迭代，阻尼係數 0.85。'],
    ['components','Connected Components','按雙向可達性找相連的節點集合。'],
    ['communities','Community Detection','對無向圖以 Louvain 分群並固定亂數種子。'],
    ['cross','Cross-category Relationships','按實體類別統計跨類別關係對。']
  ];
  function highlightAnalysis(ids,edges=null) {
    if(state.view==='comparison'||state.view==='timeline'||state.view==='path'||state.view==='focus')state.view='cluster';
    state.analytic={nodes:ids,edges};state.selected=null;state.edge=null;
    refresh({fit:true,reposition:true});
  }
  function analytics() {
    const snap=selectedSnapshot(),data=snap.analysis;
    const kind=METRICS.find(m=>m[0]===state.metric);
    title('網路分析',kind[1],kind[2]+' 指標描述快照選入的關係。');
    const picker=makeSelect('分析指標',METRICS.map(([id,name])=>[id,name]),state.metric,value=>{
      state.metric=value;state.analytic=null;refresh({renderControls:false});
    });
    picker.className='analysis-select';panel.append(picker);
    panel.append(metrics([['平均度數',data.averageDegree],['連通分量',data.components.length],['跨類別邊',data.crossCount]]));
    if(['degree','between','rank'].includes(state.metric)){
      const scores=Object.entries(data[state.metric]).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,14);
      for(const [name,value] of scores){
        panel.append(row(name,value.toFixed(3),()=>selectNode(name,{center:true,open:true}),100*value/(scores[0][1]||1)));
      }
    }else if(state.metric==='cross'){
      const nodes=NODES[state.dataset];
      const links=selectedSnapshot().edges;
      for(const [a,b,count] of data.cross){
        panel.append(row(a+' ↔ '+b,count,()=>{
          const found=links.filter(e=>[nodes.get(e.source).type,nodes.get(e.target).type].sort().join('|')===[a,b].sort().join('|'));
          highlightAnalysis([...new Set(found.flatMap(e=>[e.source,e.target]))],found.map(e=>e.id));
        }));
      }
    }else{
      for(const [i,ids] of data[state.metric].entries()){
        panel.append(row((state.metric==='components'?'分量 ':'社群 ')+(i+1)+' · '+ids.slice(0,2).join('、'),ids.length,()=>highlightAnalysis(ids)));
      }
      if(state.metric==='communities')panel.append(element('p','Modularity '+data.communityModularity+'。群集視圖使用人工定義的語意分類。'));
    }
    panel.append(element('p','新增來源或更改證據會影響排序。請使用模型、企業及實驗的原始證據判斷實務意義。','meta'));
  }
  function overview(){
    const snap=selectedSnapshot();
    title('知識圖譜',SNAP_NAMES[state.dataset],'點選節點查看筆記，或沿箭頭檢查關係方向與來源。');
    panel.append(metrics([['節點',snap.stats.nodes],['關係',snap.stats.edges],['來源',snap.stats.sources]]));
    panel.append(element('h3','圖譜概況'),
      row('連通分量',snap.analysis.components.length,()=>{state.metric='components';state.tab='analysis';renderPanel();}),
      row('跨類別關係',snap.analysis.crossCount,()=>{state.metric='cross';state.tab='analysis';renderPanel();}),
      element('h3','開始探索'));
    for(const [key,story] of Object.entries(STORIES)){
      if(NODES[state.dataset].has(story.a)&&NODES[state.dataset].has(story.b))
        panel.append(row(story.title,'↗',()=>runStory(key)));
    }
    panel.append(element('p','節點面積依目前快照中的直接連線數繪製。','meta'));
  }
  function renderPanel(){
    for(const item of document.querySelectorAll('[data-panel]'))item.setAttribute('aria-pressed',String(item.dataset.panel===state.tab));
    $('back-node').disabled=state.cursor<=0;
    $('next-node').disabled=state.cursor>=state.history.length-1;
    if(state.tab==='analysis'){analytics();return;}
    const e=drawn?.edges.find(edge=>edge.id===state.edge);
    const n=infoNode(state.selected);
    if(e)edgePanel(e);
    else if(n)nodePanel(n.id,n);
    else if(state.view==='comparison')comparePanel();
    else if(state.view==='path')routePanel();
    else overview();
  }
  function refresh({fit=false,reposition=false,renderControls=true}={}){
    document.body.dataset.atlasView=state.view;
    $('snapshot').value=state.dataset;
    $('view-select').value=state.view;
    $('edges-toggle').setAttribute('aria-pressed',String(state.edgeLabels));
    for(const item of document.querySelectorAll('[data-view]'))item.setAttribute('aria-current',String(item.dataset.view===state.view));
    $('view-title').textContent=VIEWS[state.view][0];
    $('view-kicker').textContent=VIEWS[state.view][1];
    if(renderControls)controls();
    const data=modelData(),timed=state.view==='timeline';
    searchNotes=data.notes;
    drawn=viewData(data);
    for(const id of ['cy','contour-layer','region-layer','label-layer','floating-tools','minimap'])$(id).hidden=timed;
    $('timeline').hidden=!timed;
    if(timed)timeline(data.notes);
    else graph.draw(drawn,{fit,reposition});
    const empty=$('view-empty');
    const noFocus=state.view==='focus'&&!state.selected;
    empty.hidden=timed||Boolean(drawn.nodes.length&&!noFocus);
    empty.textContent=noFocus?'選擇中心節點，即可探索一至三階關係。':'目前條件沒有符合的節點。';
    $('visible-stats').textContent=drawn.nodes.length+' 節點 · '+drawn.edges.length+' 關係';
    const phase=selectedSnapshot();
    $('data-status').textContent=SNAP_NAMES[state.dataset]+' · '+phase.builtAt.slice(0,10);
    renderPanel();pushURL();
  }
  function download(name,value,type){
    const blob=value instanceof Blob?value:new Blob([value],{type:type+';charset=utf-8'});
    const link=element('a');link.href=URL.createObjectURL(blob);link.download=name;
    document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),1500);
  }
  function csv(){
    const quote=value=>'"'+String(value??'').replace(/"/g,'""')+'"';
    const lines=[['起點','終點','類型','證據','查證日期','Markdown','原始來源']];
    for(const edge of selectedSnapshot().edges){
      for(const e of edge.evidence){
        lines.push([e.origin,e.target,e.relation,e.text,e.checked,e.note,e.sourceIds.map(id=>selectedSnapshot().sources[id].url).join(' ')]);
      }
    }
    return '\ufeff'+lines.map(row=>row.map(quote).join(',')).join('\r\n');
  }
  async function exportGraph(type){
    $('export-menu').open=false;
    if(type==='png'){
      if(state.view==='timeline'){notify('請切換到圖譜視圖後匯出 PNG');return;}
      try{
        const image=await graph.png();
        if(image)download('AI-Intelligence-Atlas-'+state.view+'.png',image,'image/png');
        else notify('目前沒有可匯出的節點');
      }catch{notify('無法匯出畫面，請重試');}
    }else if(type==='json')download('AI-Intelligence-Atlas-'+state.dataset+'.json',JSON.stringify(selectedSnapshot(),null,2),'application/json');
    else if(type==='csv')download('AI-Intelligence-Atlas-'+state.dataset+'.csv',csv(),'text/csv');
  }
  function fullscreen(){
    state.presentation=!state.presentation;
    document.body.classList.toggle('presentation',state.presentation);
    $('fullscreen').setAttribute('aria-pressed',String(state.presentation));
    $('fullscreen').setAttribute('aria-label',state.presentation?'離開全螢幕':'圖譜全螢幕');
    requestAnimationFrame(()=>{graph.cy.resize();graph.fit();});
  }
  function toggleSearch(open){
    $('quick-search').classList.toggle('active',open);
    $('search-toggle').setAttribute('aria-expanded',String(open));
    if(open)$('search').focus();
  }
  function bind(){
    $('search-toggle').addEventListener('click',()=>toggleSearch(!$('quick-search').classList.contains('active')));
    $('snapshot').addEventListener('change',e=>selectSnapshot(e.target.value));
    $('view-select').addEventListener('change',e=>view(e.target.value));
    $('views').addEventListener('click',e=>{const item=e.target.closest('[data-view]');if(item)view(item.dataset.view);});
    $('edges-toggle').addEventListener('click',()=>{state.edgeLabels=!state.edgeLabels;refresh({renderControls:false});});
    $('theme').addEventListener('click',()=>changeTheme(document.documentElement.dataset.theme==='light'?'dark':'light'));
    $('share').addEventListener('click',share);
    $('export-menu').addEventListener('click',e=>{const item=e.target.closest('[data-export]');if(item)exportGraph(item.dataset.export);});
    $('search').addEventListener('input',()=>{state.searchActive=0;search();});
    $('search').addEventListener('keydown',e=>{
      if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();navigateSearch(e.key==='ArrowDown'?1:-1);}
      if(e.key==='Escape'){$('search-results').hidden=true;toggleSearch(false);}
    });
    $('search-form').addEventListener('submit',e=>{
      e.preventDefault();
      if(!$('search-results').hidden)$('search-results').querySelector('button.active')?.click();
    });
    $('clear-filters').addEventListener('click',()=>{state.path=null;clearFilters();if($('search').value)search();});
    $('exact-edge').addEventListener('change',e=>{state.relation=e.target.value;if(state.view==='path'&&state.path)state.path=findPath(modelData());refresh({fit:true});});
    for(const item of document.querySelectorAll('[data-story]'))item.addEventListener('click',()=>runStory(item.dataset.story));
    for(const item of document.querySelectorAll('[data-panel]'))item.addEventListener('click',()=>{state.tab=item.dataset.panel;renderPanel();});
    $('back-node').addEventListener('click',()=>navigateNode(-1));
    $('next-node').addEventListener('click',()=>navigateNode(1));
    $('left-toggle').addEventListener('click',()=>changePanel('left'));
    $('right-toggle').addEventListener('click',()=>changePanel('right'));
    $('close-left').addEventListener('click',()=>closePanel('left'));
    $('close-right').addEventListener('click',()=>closePanel('right'));
    $('scrim').addEventListener('click',()=>{state.mobile=null;showPanels();});
    $('zoom-in').addEventListener('click',()=>graph.zoom(1.24));
    $('zoom-out').addEventListener('click',()=>graph.zoom(.805));
    $('fit').addEventListener('click',()=>graph.fit());
    $('reset').addEventListener('click',reset);
    $('fullscreen').addEventListener('click',fullscreen);
    const handle=$('resize-handle');
    const setWidth=w=>document.documentElement.style.setProperty('--inspector',Math.max(255,Math.min(460,w))+'px');
    handle.addEventListener('pointerdown',e=>handle.setPointerCapture(e.pointerId));
    handle.addEventListener('pointermove',e=>{if(handle.hasPointerCapture(e.pointerId))setWidth(innerWidth-e.clientX);});
    handle.addEventListener('keydown',e=>{
      if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
        e.preventDefault();
        setWidth($('inspector').getBoundingClientRect().width+(e.key==='ArrowLeft'?15:-15));
      }
    });
    mobile.addEventListener('change',()=>{state.mobile=null;showPanels();refresh({fit:true,reposition:true});});
    matchMedia('(orientation: portrait)').addEventListener('change',()=>refresh({fit:true,reposition:true}));
    document.addEventListener('keydown',e=>{
      if((e.key==='/'||((e.metaKey||e.ctrlKey)&&e.key==='k'))&&!['INPUT','SELECT','TEXTAREA'].includes(document.activeElement?.tagName)){
        e.preventDefault();toggleSearch(true);
      }
      if(e.key==='Escape'&&state.presentation)fullscreen();
      else if(e.key==='Escape'&&state.mobile){state.mobile=null;showPanels();}
    });
  }
  function start(){
    let theme='dark';
    try{if(localStorage.getItem('atlas-theme')==='light')theme='light';}catch{}
    changeTheme(theme);
    for(const [,label,color] of DATA.families){
      const node=element('span'),line=element('i');line.style.setProperty('--signal',color);
      node.append(line,label);$('legend').append(node);
    }
    bind();renderFilters();
    const requested=query.get('node');
    if(infoNode(requested)){state.selected=requested;rememberNode(requested);openPanel(true);}
    else showPanels();
    if(state.view==='path'&&state.source&&state.target)state.path=findPath(modelData());
    refresh({fit:true,reposition:true});
    document.documentElement.dataset.ready='true';
  }
  start();
})();
