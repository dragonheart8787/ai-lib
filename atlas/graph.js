'use strict';

window.AtlasGraph = class AtlasGraph {
  constructor({engine, stage, labels, regions, contours, map, types, groups, families, onNode, onEdge, onBlank, onView}) {
    Object.assign(this,{stage,labels,regions,contours,map,types,onEdge,groups,families,onView});
    this.pins = new Map();
    this.labelWidths = new Map();
    this.controls = document.getElementById('mode-controls');
    this.navigation = stage.querySelector('.nav-tools');
    this.mapLayer = document.createElement('canvas');
    this.mapLayer.width = map.width;
    this.mapLayer.height = map.height;
    this.measure = document.createElement('canvas').getContext('2d');
    this.current = {nodes:[],edges:[],positions:{},visible:[],regions:[],communities:[]};
    this.cy = cytoscape({
      container:engine, elements:[], layout:{name:'preset'}, minZoom:.13,maxZoom:3.4,
      boxSelectionEnabled:false, selectionType:'single', autounselectify:true,
      hideEdgesOnViewport:false, textureOnViewport:false,
      touchTapThreshold:9, desktopTapThreshold:4, style:this.rules()
    });
    this.cy.on('mouseover mouseout','node',e=>{
      this.hovered=e.type==='mouseover'?e.target.id():null;
      this.rankedNotes=null;
      e.target.toggleClass('hovered',Boolean(this.hovered));this.queue();
    });
    this.cy.on('tap','node', e=>onNode(e.target.id()));
    this.cy.on('tap','edge', e=>onEdge(e.target.id()));
    this.cy.on('tap', e=>{if(e.target===this.cy) onBlank();});
    this.cy.on('zoom pan resize',()=>this.queue());
    this.cy.on('position',()=>{
      this.invalidateGeometry();
      this.queue();
    });
    this.cy.on('free','node', e=>{if(this.pins.has(e.target.id())) this.pins.set(e.target.id(),{...e.target.position()});});
    this.map.addEventListener('pointerdown',e=>this.navigateMap(e));
    this.map.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();this.fit();}});
    this.resize = new ResizeObserver(()=>{this.cy.resize();this.queue();});
    this.resize.observe(stage);
  }
  invalidateGeometry() {
    this.communityShapes=null;
    this.mapTransform=null;
  }
  readPaint(key) {return getComputedStyle(document.documentElement).getPropertyValue(key).trim();}
  rules() {
    const line=this.readPaint('--canvas');
    const tint=this.readPaint('--accent');
    const light=document.documentElement.dataset.theme==='light';
    return [
      {selector:'node', style:{
        'shape':'data(shape)','width':'data(size)','height':'data(size)',
        'background-color':'data(color)','background-opacity':.9,
        'border-width':1.8,'border-color':line,
        'underlay-opacity':0,'overlay-opacity':0,
        'text-events':'no',
        'background-image':'data(icon)','background-width':'55%','background-height':'55%',
        'background-fit':'contain','background-image-opacity':.88
      }},
      {selector:'node.secondary',style:{'border-width':2,'border-color':light?'#586477':'#929cab'}},
      {selector:'node.core',style:{'background-opacity':1,'border-width':2.8,'border-color':light?'#303d51':'#e4e8ee','z-index':2}},
      {selector:'node.hovered, node.midpoint',style:{'border-width':3,'border-color':tint,'underlay-color':tint,'underlay-opacity':.1,'underlay-padding':4}},
      {selector:'node.hot',style:{'border-width':3,'border-color':tint,'z-index':7}},
      {selector:'node.selected',style:{'underlay-opacity':.14,'underlay-color':tint,'underlay-padding':5,'border-width':3.2,'z-index':10}},
      {selector:'node.pinned',style:{'border-style':'double','border-width':4,'border-color':'#f3c79c'}},
      {selector:'edge',style:{
        'curve-style':'unbundled-bezier','control-point-distances':'data(bend)','control-point-weights':.5,'width':1.3,'line-color':'data(color)','target-arrow-color':'data(color)',
        'source-arrow-color':'data(color)','target-arrow-shape':'none','source-arrow-shape':'none',
        'arrow-scale':.68,'opacity':light?.53:.52,'overlay-opacity':0,'overlay-padding':11,
        'line-style':'data(style)'
      }},
      {selector:'edge.cross',style:{opacity:light?.62:.64,'width':1.55}},
      {selector:'edge.bridge',style:{opacity:.86,width:1.9}},
      {selector:'edge.hot, edge.selected, edge.directional',style:{'target-arrow-shape':'triangle','source-arrow-shape':'data(reverse)'}},
      {selector:'edge.route',style:{'curve-style':'straight'}},
      {selector:'edge.hot',style:{width:2.45,opacity:.94,'arrow-scale':.88,'z-index':6}},
      {selector:'edge.selected',style:{width:3.1,opacity:1,'arrow-scale':.98,'z-index':10}},
      {selector:'node.dim',style:{opacity:.43}},
      {selector:'edge.dim',style:{opacity:.19}},
      {selector:'node.added',style:{'border-color':'#71e2a7','border-width':3}},
      {selector:'node.removed',style:{'border-color':'#ef9f8e','border-style':'dashed','border-width':3,'opacity':.76}},
      {selector:'edge.added',style:{'line-color':'#71e2a7','target-arrow-color':'#71e2a7','source-arrow-color':'#71e2a7','width':2.1,opacity:.8}},
      {selector:'edge.removed',style:{'line-color':'#ef9f8e','target-arrow-color':'#ef9f8e','source-arrow-color':'#ef9f8e','line-style':'dashed','width':2.2,opacity:.82}}
    ];
  }
  theme() {
    this.cy.style().fromJson(this.rules()).update();
    this.invalidateGeometry();
    this.queue();
  }
  draw(data,{fit=false,reposition=false}={}) {
    this.current=data;
    this.rankedNotes=null;
    this.invalidateGeometry();
    const activeNodes=new Set(data.nodes.map(n=>n.id));
    const activeEdges=new Set(data.edges.map(e=>e.id));
    const cy=this.cy;
    if(this.layout!==data.layout){
      this.layout=data.layout;
      for(const node of cy.nodes())if(node.locked())node.unlock();
    }
    cy.batch(()=>{
      cy.edges().filter(e=>!activeEdges.has(e.id())).remove();
      cy.nodes().filter(n=>!activeNodes.has(n.id())).remove();
      for(const row of data.nodes){
        const shape=this.types[row.type];
        const degree=data.degrees[row.id]||0;
        const route=data.primaryPath.has(row.id);
        const centrality=data.between[row.id]||0;
        const core=degree>=6||centrality>=.088;
        const secondary=!core&&(degree>=3||centrality>=.035);
        const size=route?(data.midpoints.has(row.id)?44:38):core?37:secondary?30:23;
        const info={id:row.id,color:shape.color,shape:shape.shape,icon:shape.icon,size,type:row.type};
        let n=cy.getElementById(row.id);
        const location=(!route&&this.pins.get(row.id))||data.positions[row.id]||{x:0,y:0};
        if(n.empty()) n=cy.add({group:'nodes',data:info,position:location});
        else{
          if(n.data('size')!==size)n.data('size',size);
          if(reposition&&!n.locked()) n.position(location);
        }
        n.toggleClass('core',core);
        n.toggleClass('secondary',secondary);
        n.toggleClass('midpoint',data.midpoints.has(row.id));
        n.toggleClass('added',row.delta==='added');
        n.toggleClass('removed',row.delta==='removed');
        const pinned=this.pins.has(row.id)&&!route;
        n.toggleClass('pinned',pinned);
        if(pinned&&!n.locked())n.lock();
        if(!pinned&&n.locked())n.unlock();
      }
      for(const row of data.edges){
        const directed = row.evidence[0];
        const reverse = row.evidence.some(r=>r.origin===directed.target);
        const family=directed.family;
        const cross=data.groups.get(row.source)!==data.groups.get(row.target);
        const bridge=cross&&Math.max(data.between[row.source]||0,data.between[row.target]||0)>.055;
        const info={id:row.id,source:directed.origin,target:directed.target,
          color:this.families.get(family)[1],reverse:reverse?'triangle':'none',
          bend:(directed.origin<directed.target?1:-1)*(cross?13:5),style:family==='industry'?'dashed':family==='research'?'dotted':'solid'};
        let edge=cy.getElementById(row.id);
        if(edge.nonempty()&&(edge.source().id()!==info.source||edge.target().id()!==info.target)){edge.remove();edge=cy.collection();}
        if(edge.empty()) edge=cy.add({group:'edges',data:info});
        else if(edge.data('color')!==info.color||edge.data('style')!==info.style||
                edge.data('reverse')!==info.reverse||edge.data('bend')!==info.bend)edge.data(info);
        edge.toggleClass('cross',cross);
        edge.toggleClass('bridge',bridge&&data.layout==='intelligence');
        edge.toggleClass('directional',this.near===true);
        edge.toggleClass('route',data.primaryPath.size>0&&data.hotEdges.has(row.id));
        edge.toggleClass('added',row.delta==='added');
        edge.toggleClass('removed',row.delta==='removed');
      }
    });
    this.highlight(data.hotNodes,data.hotEdges,data.selected,data.edgeSelected);
    if(fit&&data.nodes.length) this.fit();
    else this.queue();
  }
  highlight(hotNodes,hotEdges,activeNode,activeEdge) {
    const cy=this.cy;
    const active=hotNodes.size>0||hotEdges.size>0;
    cy.batch(()=>{
      for(const n of cy.nodes()){
        n.toggleClass('selected',n.id()===activeNode);
        n.toggleClass('hot',hotNodes.has(n.id()));
        n.toggleClass('dim',active&&!hotNodes.has(n.id()));
      }
      for(const e of cy.edges()){
        e.toggleClass('selected',e.id()===activeEdge);
        e.toggleClass('hot',hotEdges.has(e.id()));
        e.toggleClass('dim',active&&!hotEdges.has(e.id()));
      }
    });
  }
  density() {
    const ratio=this.cy.zoom()/(this.fitScale||1);
    return [ratio,ratio>=1.58?'近景':ratio>=1.13?'中景':'全覽'];
  }
  fit() {
    const current=this.current;
    if(!current.nodes.length) return;
    this.cy.resize();
    const b=this.bounds(true);
    const w=this.cy.width(),h=this.cy.height(), controls=this.controls;
    const top=current.control?controls.offsetTop+controls.offsetHeight+14:42, bottom=46;
    const gap=w<550?18:36;
    const zoom=Math.min(current.primaryPath.size?1.48:1.23,Math.max(.13,Math.min((w-2*gap)/Math.max(90,b.x2-b.x1),(h-top-bottom)/Math.max(80,b.y2-b.y1))));
    const midX=(b.x1+b.x2)/2,midY=(b.y1+b.y2)/2;
    this.fitScale=zoom;
    this.cy.viewport({zoom,pan:{x:w/2-midX*zoom,y:(top+h-bottom)/2-midY*zoom}});
    this.queue();
  }
  bounds(withRegions=false) {
    const b={x1:Infinity,x2:-Infinity,y1:Infinity,y2:-Infinity};
    const add=(x,y)=>{b.x1=Math.min(b.x1,x);b.x2=Math.max(b.x2,x);b.y1=Math.min(b.y1,y);b.y2=Math.max(b.y2,y);};
    for (const node of this.cy.nodes()){const p=node.position();add(p.x-25,p.y-24);add(p.x+25,p.y+24);}
    if(withRegions){for(const p of this.current.frame||[]){add(p.x-25,p.y-24);add(p.x+25,p.y+24);}}
    if(withRegions){for(const region of this.current.regions){add(region.x,region.y);add(region.x+region.w,region.y+region.h);}}
    if(!Number.isFinite(b.x1)) return {x1:0,x2:1,y1:0,y2:1};
    return b;
  }
  queue() {
    if(this.frame) return;
    this.frame=requestAnimationFrame(()=>{
      this.frame=0;
      if(!this.cy.container().hidden){
        this.drawOverlay();
        this.drawMap();
      }
      const view=this.density();
      const percentage=Math.round(view[0]*100);
      if(this.onView&&percentage!==this.displayedZoom){
        this.displayedZoom=percentage;
        this.onView(...view);
      }
    });
  }
  hull(points) {
    const sorted=points.sort((a,b)=>a.x-b.x||a.y-b.y);
    const side=order=>{
      const result=[];
      for(const c of order){
        while(result.length>1){
          const b=result.at(-1),a=result.at(-2);
          if((b.x-a.x)*(c.y-a.y)>(b.y-a.y)*(c.x-a.x))break;
          result.pop();
        }
        result.push(c);
      }
      return result.slice(0,-1);
    };
    return [...side(sorted),...side(sorted.reverse())];
  }
  buildCommunityShapes() {
    const offsets=Array.from({length:8},(_,i)=>[Math.cos(i*Math.PI/4),Math.sin(i*Math.PI/4)]);
    const shapes=[];
    for(const area of this.current.communities){
      const active=area.ids.map(id=>this.cy.getElementById(id)).filter(n=>n.nonempty());
      if(active.length<2)continue;
      const cloud=active.flatMap(n=>{
        const {x,y}=n.position(),r=n.data('size')/2+25;
        return offsets.map(([dx,dy])=>({x:x+r*dx,y:y+r*dy}));
      });
      const hull=this.hull(cloud);
      const path=new Path2D();
      const mid=(p,q)=>[(p.x+q.x)/2,(p.y+q.y)/2];
      path.moveTo(...mid(hull.at(-1),hull[0]));
      for(const [i,p] of hull.entries()){
        path.quadraticCurveTo(p.x,p.y,...mid(p,hull[(i+1)%hull.length]));
      }
      path.closePath();
      shapes.push({area,path,x:active.reduce((sum,n)=>sum+n.position().x,0)/active.length,
        top:Math.min(...hull.map(p=>p.y)),bottom:Math.max(...hull.map(p=>p.y))});
    }
    return shapes;
  }
  drawCommunities(place,w,h,scale,pan) {
    const canvas=this.contours, dpr=devicePixelRatio||1;
    const width=Math.round(w*dpr),height=Math.round(h*dpr);
    if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
    const ctx=canvas.getContext('2d');
    ctx.resetTransform();ctx.clearRect(0,0,width,height);
    ctx.setTransform(dpr*scale,0,0,dpr*scale,dpr*pan.x,dpr*pan.y);
    const light=document.documentElement.dataset.theme==='light';
    this.communityShapes??=this.buildCommunityShapes();
    for(const {area,path,x,top,bottom} of this.communityShapes){
      ctx.fillStyle=area.color;ctx.strokeStyle=area.color;
      ctx.globalAlpha=light?.13:.063;ctx.fill(path);
      ctx.globalAlpha=light?.42:.21;ctx.lineWidth=1/scale;ctx.stroke(path);ctx.globalAlpha=1;
      const center=x*scale+pan.x;
      const tag=place(area.label,area.id,'group-caption',tw=>[
        [center-tw/2,top*scale+pan.y-19],[center-tw/2,bottom*scale+pan.y+3]
      ]);
      if(tag)tag.style.setProperty('--community',light?'#425067':area.color);
    }
  }
  drawOverlay() {
    const cy=this.cy,w=cy.width(),h=cy.height(),scale=cy.zoom(),pan=cy.pan();
    if(!w||!h)return;
    const sheet=this.current,[relative]=this.density(),route=sheet.primaryPath?.size>0;
    const near=relative>=1.58,mid=relative>=1.13;
    const detail=mid?'detail':'overview';
    if(this.labels.dataset.density!==detail)this.labels.dataset.density=detail;
    if(this.near!==near){this.near=near;cy.edges().toggleClass('directional',near);}
    const labels=document.createDocumentFragment(),regions=document.createDocumentFragment();
    const obstacles=[],points=new Map();
    const control=this.controls;
    const fixedTop=sheet.control?control.offsetTop+control.offsetHeight+7:44;
    const nav=this.navigation.getBoundingClientRect();
    const stage=this.stage.getBoundingClientRect();
    if(nav.width&&nav.height)obstacles.push({x:nav.left-stage.left,y:nav.top-stage.top,w:nav.width,h:nav.height});
    for(const n of cy.nodes()){
      const {x,y}=n.renderedPosition(),r=n.renderedWidth()/2+2;
      if(x+r<0||x-r>w||y+r<0||y-r>h)continue;
      points.set(n.id(),{x,y,r,core:n.hasClass('core'),secondary:n.hasClass('secondary')});
      obstacles.push({x:x-r,y:y-r,w:2*r,h:2*r});
    }
    const place=(label,id,klass,choices,fragment=labels)=>{
      const edge=klass==='edge-label',caption=klass==='group-caption';
      const core=klass.includes('essential');
      const emphasized=klass.includes('emphasis');
      const size=caption?(w<525?9:10):edge?10:route?(w<525?12:13):core||emphasized?13:mid?12:11.5;
      const height=route?(edge?23:20):18;
      const weight=caption?790:edge?630:core||emphasized?740:640;
      const key=label+'|'+size+'|'+weight;
      let tw=this.labelWidths.get(key);
      if(tw===undefined){
        this.measure.font=weight+' '+size+'px system-ui, "Noto Sans TC", sans-serif';
        tw=Math.ceil(this.measure.measureText(label).width)+(caption?33:edge?19:12);
        this.labelWidths.set(key,tw);
      }
      for(const candidate of choices(tw)){
        const [x,y]=candidate.map(Math.round);
        if(x<5||y<fixedTop||x+tw>w-5||y+height>h-6||
          obstacles.some(b=>x<b.x+b.w&&x+tw>b.x&&y<b.y+b.h&&y+height>b.y))continue;
        const labelEl=document.createElement(edge?'button':'span');
        labelEl.className=klass;labelEl.dataset.id=id;
        labelEl.style.left=x+'px';labelEl.style.top=y+'px';
        labelEl.textContent=label;
        if(edge)labelEl.onclick=()=>this.onEdge(id);
        obstacles.push({x:x-1,y:y-1,w:tw+3,h:height+3});fragment.append(labelEl);
        return labelEl;
      }
      return null;
    };
    for(const region of sheet.regions){
      const x=region.x*scale+pan.x,y=region.y*scale+pan.y,rw=region.w*scale,rh=region.h*scale;
      if(rw<30||rh<15||x>w||y>h||x+rw<0||y+rh<0)continue;
      const block=document.createElement('div');
      block.className='region-box';block.style.setProperty('--region',region.color);
      Object.assign(block.style,{left:x+'px',top:y+'px',width:rw+'px',height:rh+'px'});
      const title=document.createElement('span');title.className='region-title';title.textContent=region.label;
      block.append(title);regions.append(block);
    }
    const rank=row=>(sheet.selected===row.id?1000:0)+(this.hovered===row.id?450:0)+
      (sheet.hotNodes.has(row.id)?200:0)+(row.delta==='added'?11:0)+(sheet.degrees[row.id]||0)+(sheet.between?.[row.id]||0)*22;
    this.rankedNotes??=[...sheet.nodes].sort((a,b)=>rank(b)-rank(a)||a.id.localeCompare(b.id));
    const representatives=new Map();
    const cap=near?88:mid?63:w>=1100?49:w>=700?37:21;
    let count=0;
    const nodes=()=>{
      for(const note of this.rankedNotes){
        const p=points.get(note.id);
        if(!p)continue;
        const preferred=sheet.hotNodes.has(note.id)||sheet.selected===note.id||this.hovered===note.id;
        const group=sheet.groups.get(note.id);
        const prior=representatives.get(group)||0;
        if(!preferred&&(count>=cap||(!near&&prior>=(mid?9:w<550?4:7))||(route&&!mid)))continue;
        const compactRoute=route&&sheet.pathVertical&&w<460;
        const label=(route||near)&&!compactRoute?note.id:note.label;
        const trim=route||near?46:33;
        const tier=p.core?' essential':p.secondary?' supporting':'';
        const placed=place(label.length>trim?label.slice(0,trim-1)+'…':label,note.id,'graph-label'+tier+(preferred?' emphasis':''),
          tw=>{
            const above=[p.x-tw/2,p.y-p.r-21],below=[p.x-tw/2,p.y+p.r+3];
            const right=[p.x+p.r+4,p.y-9],left=[p.x-p.r-tw-5,p.y-9];
            if(route)return sheet.pathVertical?[left,right,below]:[below,above,right,left];
            return p.core?[below,right,left,above]:[right,left,below,above];
          });
        if(placed){representatives.set(group,prior+1);count++;}
      }
    };
    this.drawCommunities(place,w,h,scale,pan);
    nodes();
    if(route||near||sheet.edgeLabels){
      let shown=0;
      for(const row of [...sheet.edges].sort((a,b)=>Number(sheet.hotEdges.has(b.id))-Number(sheet.hotEdges.has(a.id)))){
        const hot=sheet.hotEdges.has(row.id);
        if(shown>=22||(route&&!hot&&!near))continue;
        const e=cy.getElementById(row.id),pt=e.renderedMidpoint();
        if(!Number.isFinite(pt.x)||!Number.isFinite(pt.y))continue;
        const placed=place(row.evidence[0].relation,row.id,'edge-label',tw=>sheet.pathVertical&&route?
          [[pt.x+12,pt.y-11],[pt.x-tw-12,pt.y-11]]:
          [[pt.x-tw/2,pt.y-(route?37:23)],[pt.x-tw/2,pt.y+6],[pt.x+5,pt.y-23]]);
        if(placed)shown++;
      }
    }
    this.regions.replaceChildren(regions);
    this.labels.replaceChildren(labels);
  }
  drawMap() {
    const map=this.map,ctx=map.getContext('2d');
    const w=map.width,h=map.height;
    ctx.clearRect(0,0,w,h);
    if(!this.current.nodes.length) return;
    if(!this.mapTransform){
      const b=this.bounds(true);
      const scale=Math.min((w-16)/(b.x2-b.x1||1),(h-16)/(b.y2-b.y1||1));
      const ox=(w-(b.x2-b.x1)*scale)/2-b.x1*scale,oy=(h-(b.y2-b.y1)*scale)/2-b.y1*scale;
      const loc=p=>[p.x*scale+ox,p.y*scale+oy];
      this.mapTransform={scale,ox,oy,loc};
      const layer=this.mapLayer.getContext('2d');
      layer.clearRect(0,0,w,h);
      layer.globalAlpha=.6;layer.strokeStyle=this.readPaint('--hardline');layer.lineWidth=1;
      layer.beginPath();
      for(const e of this.cy.edges()){
        layer.moveTo(...loc(e.source().position()));layer.lineTo(...loc(e.target().position()));
      }
      layer.stroke();
      layer.globalAlpha=.9;
      for(const node of this.cy.nodes()){
        const [x,y]=loc(node.position());layer.fillStyle=node.data('color');
        layer.fillRect(x-1.2,y-1.2,2.4,2.4);
      }
    }
    ctx.drawImage(this.mapLayer,0,0);
    const {loc,scale}=this.mapTransform;
    const pan=this.cy.pan(), zoom=this.cy.zoom();
    const start=loc({x:-pan.x/zoom,y:-pan.y/zoom});
    const size=[this.cy.width()*scale/zoom,this.cy.height()*scale/zoom];
    ctx.globalAlpha=1;ctx.strokeStyle=this.readPaint('--accent');ctx.lineWidth=1.8;
    ctx.strokeRect(Math.max(1,start[0]),Math.max(1,start[1]),
                   Math.max(1,Math.min(w-2,start[0]+size[0])-Math.max(1,start[0])),
                   Math.max(1,Math.min(h-2,start[1]+size[1])-Math.max(1,start[1])));
  }
  navigateMap(event) {
    if(!this.mapTransform) return;
    const rect=this.map.getBoundingClientRect(),tp=this.mapTransform;
    const x=(event.clientX-rect.x)*this.map.width/rect.width;
    const y=(event.clientY-rect.y)*this.map.height/rect.height;
    const zoom=this.cy.zoom();
    this.cy.pan({x:this.cy.width()/2-((x-tp.ox)/tp.scale)*zoom,
                 y:this.cy.height()/2-((y-tp.oy)/tp.scale)*zoom});
  }
  zoom(factor) {
    this.cy.zoom({level:this.cy.zoom()*factor,renderedPosition:{x:this.cy.width()/2,y:this.cy.height()/2}});
  }
  center(id) {
    const node=this.cy.getElementById(id);
    if(node.empty()) return;
    const pos=node.renderedPosition();
    if(pos.x<55||pos.y<95||pos.x>this.cy.width()-55||pos.y>this.cy.height()-75) this.cy.center(node);
  }
  pin(id) {
    const n=this.cy.getElementById(id);
    if(n.empty()) return null;
    if(this.pins.has(id)){
      n.unlock();n.removeClass('pinned');this.pins.delete(id);return false;
    }
    this.pins.set(id,{...n.position()});n.lock();n.addClass('pinned');return true;
  }
  async png() {
    const layer=this.cy, r=layer.container().getBoundingClientRect();
    if(!r.width||!r.height||!layer.nodes().length)return null;
    const factor=2;
    const bitmap=await createImageBitmap(await layer.png({output:'blob-promise',scale:factor}));
    const canvas=document.createElement('canvas');
    canvas.width=Math.round(r.width*factor);canvas.height=Math.round(r.height*factor);
    const ctx=canvas.getContext('2d');ctx.scale(factor,factor);
    ctx.fillStyle=this.readPaint('--canvas');ctx.fillRect(0,0,r.width,r.height);
    ctx.drawImage(this.contours,0,0,r.width,r.height);
    for(const item of this.regions.children){
      const box=item.getBoundingClientRect(),css=getComputedStyle(item),x=box.left-r.left,y=box.top-r.top;
      ctx.fillStyle=css.backgroundColor;ctx.fillRect(x,y,box.width,box.height);
      ctx.strokeStyle=css.borderColor;ctx.strokeRect(x+.5,y+.5,box.width-1,box.height-1);
      const title=item.firstElementChild;
      if(title){
        ctx.fillStyle=getComputedStyle(title).color;ctx.font='700 11px system-ui';
        ctx.textBaseline='top';ctx.fillText(title.textContent,x+10,y+7,Math.max(1,box.width-18));
      }
    }
    ctx.drawImage(bitmap,0,0,r.width,r.height);bitmap.close();
    for(const item of this.labels.children){
      const box=item.getBoundingClientRect(),css=getComputedStyle(item),x=box.left-r.left,y=box.top-r.top;
      ctx.fillStyle=css.backgroundColor;ctx.fillRect(x,y,box.width,box.height);
      ctx.fillStyle=css.color;ctx.font=css.fontWeight+' '+css.fontSize+' system-ui';
      ctx.textBaseline='middle';ctx.fillText(item.textContent,x+4,y+box.height/2);
    }
    return new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
  }
};
