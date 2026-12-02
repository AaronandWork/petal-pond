'use strict';

(async function startPond(){
  const $=s=>document.querySelector(s);
  const surface=$('#surface'),bed=$('#water'),scene=$('#pond'),ctx=surface.getContext('2d');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const water=new PondWater(bed),field=new WaveField(),current=new SurfaceCurrent();
  const marks=new SurfaceMarks();
  const notice=$('#notice');let noticeTimer,quietTimer;
  function tell(text){notice.textContent=text;notice.classList.add('shown');clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>notice.classList.remove('shown'),2100);}
  if(location.protocol==='file:'){
    await new Promise(resolve=>{const tag=document.createElement('script');tag.src='offline-art.js';tag.onload=tag.onerror=resolve;document.head.append(tag);});
  }
  const art=new Map();
  function load(name,extension){
    const id=name+'.'+extension;
    if(!art.has(id))art.set(id,new Promise((resolve,reject)=>{
      const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(new Error('无法载入 '+name));
      img.src=window.offlinePondArt?.[id]||'assets/'+id;
    }));return art.get(id);
  }
  const [[atlas,bloom,...koi]]=await Promise.all([Promise.all([load('petals','png'),load('flowers','png'),...['koi-0','koi-1','koi-2'].map(n=>load(n,'png'))]),document.fonts.load('40px PondInk','爱你，陈默鑫')]);
  const garden=new PetalGarden(atlas),school=new KoiSchool(koi);garden.calm=reduced.matches;let w=0,h=0,scale=1,layout=0;
  let mode='stir',hue=0,active=null,previousHover=null,frame=0,lastFrame=0,clock=0,awakeUntil=0;
  let keyboard=null,keyboardStroke=null,accumulator=0;
  let lastTrailTime=-2;
  const foley=new PondSound(()=>{updateSound();tell('水声暂时无法载入，轻点声音按钮可重试');});
  function updateSound(){
    const button=$('#sound'),label=foley.enabled?'关闭水声':'开启水声';
    button.setAttribute('aria-pressed',String(foley.enabled));button.setAttribute('aria-label',label);button.title=label;
  }
  $('#sound').onclick=()=>{foley.toggle();updateSound();};
  function activity(){
    awakeUntil=performance.now()+3200;
    if(!frame&&!document.hidden)frame=requestAnimationFrame(tick);
  }
  function quiet(){
    scene.classList.remove('quiet');clearTimeout(quietTimer);quietTimer=setTimeout(()=>scene.classList.add('quiet'),2600);
  }
  function controls(){
    const writing=mode==='write';garden.writing=writing;scene.classList.toggle('writing',writing);
    for(const id of ['stir','write']){const b=$('#'+id),on=id===mode;b.classList.toggle('selected',on);b.setAttribute('aria-pressed',String(on));}
    $('.ink-tools').hidden=!writing;$('#undo').disabled=!garden.strokes.length;
    const spread=$('#scatter');spread.querySelector('span').textContent=garden.scattered?'聚字':'散花';
    spread.setAttribute('aria-pressed',String(garden.scattered));spread.title=garden.scattered?'让花瓣聚成人名':'让花瓣散成一颗心';
    $('#hint').textContent=garden.scattered?'再点「聚字」，让花瓣回到你的名字':'划过水面，拨开花瓣';
  }
  function setMode(value){
    if(mode===value)return;mode=value;
    if(value==='write'&&!garden.scattered)garden.disperse(true);
    if(value==='write')tell('在水面写字，笔迹会留在这台设备');
    controls();quiet();activity();foley.release();foley.drop(.19);
  }
  $('#write').onclick=()=>setMode('write');$('#stir').onclick=()=>setMode('stir');
  $('#scatter').onclick=()=>{
    garden.disperse(!garden.scattered);controls();quiet();activity();
    foley.turn(garden.scattered);
    field.disturb(.5,.5,.47,3);marks.ring(w*.5,h*.5,.42);
  };
  function undo(){if(!garden.strokes.length)return;garden.undo();controls();activity();foley.drop(.18);tell('已撤回上一笔');}
  $('#undo').onclick=undo;
  document.querySelectorAll('.pigment').forEach(b=>b.onclick=()=>{
    hue=Number(b.dataset.color);document.querySelectorAll('.pigment').forEach(v=>v.setAttribute('aria-pressed',String(v===b)));foley.drop(.16);
  });

  async function resize(){
    const ticket=++layout;
    const cssW=scene.clientWidth,cssH=scene.clientHeight;
    const ratio=Math.min(.85,1184/Math.max(cssW,cssH));
    const nw=Math.max(180,Math.round(cssW*ratio)),nh=Math.max(150,Math.round(cssH*ratio));
    const view=cssW/cssH<.8?'tall':'wide';
    const [image,bank]=await Promise.all([load('water-'+view,'webp'),load('bank-'+view,'png')]);
    if(ticket!==layout)return;
    if(nw!==w||nh!==h){
      if(active?.stroke)garden.store();
      const firstView=!w;active=null;keyboardStroke=null;w=nw;h=nh;scale=w/cssW;
      bed.width=surface.width=w;bed.height=surface.height=h;ctx.imageSmoothingEnabled=false;
      field.resize(w,h);current.resize(w,h);garden.resize(w,h);if(firstView&&!garden.scattered&&!reduced.matches)garden.arrive();school.resize(w,h);marks.rings.length=marks.drops.length=marks.trail.length=0;keyboard=null;
    }
    water.setImage(image,bank);controls();activity();render();
    scene.dataset.ready='true';
  }
  const layoutWatcher=new ResizeObserver(resize);layoutWatcher.observe(scene);await resize();

  function render(){
    if(!w)return;
    water.draw(field,clock,!reduced.matches,school);ctx.clearRect(0,0,w,h);
    if(!water.gl || water.lost)school.drawFallback(ctx,water.bank);
    marks.draw(ctx,garden.unit);garden.draw(ctx,bloom);
    if(keyboard && document.activeElement===surface){
      ctx.save();ctx.strokeStyle='#ffedbb';ctx.setLineDash([2,3]);ctx.beginPath();ctx.arc(keyboard.x,keyboard.y,7,0,Math.PI*2);ctx.stroke();ctx.restore();
    }
  }
  function tick(now){
    frame=0;if(document.hidden||!w)return;
    const elapsed=now-lastFrame,interval=1000/60;
    if(elapsed>=interval-1.1){
      const dt=Math.min(.065,Math.max(0,elapsed/1000));lastFrame=now;clock+=dt;accumulator+=dt;
      while(accumulator>=1/45){field.step();current.step(1/45);accumulator-=1/45;}
      water.updatePlants(field,current,dt,clock,reduced.matches);
      if(!reduced.matches)school.update(dt,clock,field,current);
      const settled=garden.advance(current,clock,dt,reduced.matches,land);
      if(settled && garden.scattered && mode==='stir')foley.landing(.5);
      marks.update(dt,field,w,h);render();
    }
    if(!reduced.matches||now<awakeUntil)frame=requestAnimationFrame(tick);
  }
  function land(p){
    marks.ring(p.x,p.y,.23);field.disturb(p.x/w,p.y/h,.14,1.5);foley.landing(p.x/w);
  }
  function tapWater(p,energy){
    field.disturb(p.x/w,p.y/h,-energy*.92,2.4);
    current.wake(p.x,p.y,0,0,energy*62,clamp(garden.unit*.084,22,58));
    garden.push(p.x,p.y,0,0,energy*.48);marks.tap(p.x,p.y,energy,garden.unit,reduced.matches);
    school.startle(p.x,p.y,energy,clock);activity();
  }
  function dragWater(from,to,seconds,weight,showTrail){
    const dx=to.x-from.x,dy=to.y-from.y,distance=Math.hypot(dx,dy);
    if(distance<.35)return;
    const speed=distance/Math.max(.008,seconds)/garden.unit,energy=clamp(.15+speed*.66,.15,1.75)*weight;
    const nx=-dy/distance,ny=dx/distance,radius=clamp(garden.unit*(.045+.032*Math.min(1,energy)),15,53);
    const count=Math.min(26,Math.ceil(distance/Math.max(4,radius*.32))),piece=distance/count;
    for(let j=1;j<=count;j++){
      const t=j/count,x=from.x+t*dx,y=from.y+t*dy,offset=radius*.31;
      const impulse=Math.min(1.6,piece/radius*1.6)*energy;
      current.wake(x,y,dx,dy,Math.min(28,piece)*energy*1.7,radius);
      field.disturb(x/w,y/h,-impulse*.54,2);
      field.disturb((x+nx*offset)/w,(y+ny*offset)/h,impulse*.41,1.8);
      field.disturb((x-nx*offset)/w,(y-ny*offset)/h,impulse*.41,1.8);
      if(showTrail && !reduced.matches && (j===count||j%2===0)){
        marks.stroke(x,y,dx,dy,energy,clock-lastTrailTime<.14);lastTrailTime=clock;
      }
    }
    school.startle(to.x,to.y,energy,clock);if(showTrail)foley.movement(energy,to.x/w);activity();
  }
  function inputPoint(e){const r=surface.getBoundingClientRect();return {x:clamp((e.clientX-r.left)*w/r.width,0,w),y:clamp((e.clientY-r.top)*h/r.height,0,h)};}
  function startStroke(p){
    const stroke=garden.beginStroke(p.x,p.y,hue);if(!stroke)tell('花瓣已满，可先留影或撤回一笔');
    controls();activity();return stroke;
  }
  function drawLine(stroke,from,to){
    const dx=to.x-from.x,dy=to.y-from.y,len=Math.hypot(dx,dy);
    const interval=clamp(garden.unit*.0062,2.15,4.5);
    if(len<interval)return from;
    const count=Math.floor(len/interval);
    let last=from;
    for(let i=1;i<=count;i++){const t=i*interval/len;last={x:from.x+dx*t,y:from.y+dy*t};if(!garden.addInk(stroke,last.x,last.y))break;}
    activity();return last;
  }
  surface.addEventListener('pointerdown',e=>{
    if(active||e.button!==0)return;surface.setPointerCapture(e.pointerId);keyboard=null;const p=inputPoint(e);
    active={id:e.pointerId,...p,stroke:mode==='write'?startStroke(p):null,inkAt:p,time:performance.now()};lastTrailTime=-2;
    tapWater(p,mode==='stir'?1.35:.24);quiet();
    foley.drop(mode==='write'?.26:.62,p.x/w);
  });
  surface.addEventListener('pointermove',e=>{
    const p=inputPoint(e),now=performance.now();
    if(active && active.id===e.pointerId){
      const dx=p.x-active.x,dy=p.y-active.y;
      if(mode==='write'&&active.stroke){active.inkAt=drawLine(active.stroke,active.inkAt,p);field.disturb(p.x/w,p.y/h,.10,1.6);}
      else if(mode==='stir'){dragWater(active,p,(now-active.time)/1000,1,true);}
      if(mode==='write' && active.stroke && Math.hypot(dx,dy)>1)foley.movement(Math.min(1,Math.hypot(dx,dy)/Math.max(1,now-active.time)),p.x/w,true);
      active.x=p.x;active.y=p.y;active.time=now;activity();
    }else if(!active&&mode==='stir'&&e.pointerType==='mouse'){
      if(previousHover && now-previousHover.time<13)return;
      if(previousHover && now-previousHover.time<160){
        dragWater(previousHover,p,(now-previousHover.time)/1000,.17,false);
      }
      previousHover={...p,time:now};
    }
  });
  function finish(e){
    if(!active||e.pointerId!==active.id)return;
    if(active.stroke&&!garden.store())tell('当前浏览器无法记住笔迹，可用留影保存');
    foley.release();active=null;controls();activity();
  }
  ['pointerup','pointercancel','lostpointercapture'].forEach(name=>surface.addEventListener(name,finish));
  surface.addEventListener('pointerleave',()=>{previousHover=null;});
  surface.addEventListener('keydown',e=>{
    keyboard??={x:w*.5,y:h*.5};const p=keyboard;
    if(e.key===' '||e.key==='Enter'){
      e.preventDefault();if(!e.repeat){if(mode==='write')keyboardStroke=startStroke(p);tapWater(p,mode==='write'?.28:1.35);foley.drop(mode==='write'?.26:.62,p.x/w);}return;
    }
    const direction={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
    if(!direction)return;e.preventDefault();const d=clamp(garden.unit*.025,5,14),next={x:clamp(p.x+d*direction[0],0,w),y:clamp(p.y+d*direction[1],0,h)};
    if(keyboardStroke)drawLine(keyboardStroke,p,next);else if(mode==='stir')dragWater(p,next,.055,.82,true);
    keyboard=next;activity();
  });
  function finishKeys(){foley.release();if(keyboardStroke){garden.store();keyboardStroke=null;}activity();}
  surface.addEventListener('keyup',e=>{if(e.key===' '||e.key==='Enter')finishKeys();});
  surface.addEventListener('blur',()=>{keyboard=null;finishKeys();});
  window.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'&&garden.strokes.length){e.preventDefault();undo();}});
  window.addEventListener('pagehide',()=>{foley.silence();garden.store();});
  $('#save').onclick=async()=>{
    const out=document.createElement('canvas'),factor=Math.min(2,2048/Math.max(w,h));
    out.width=Math.round(w*factor);out.height=Math.round(h*factor);const image=out.getContext('2d');image.imageSmoothingEnabled=false;
    render();water.capture(image,out.width,out.height);image.drawImage(surface,0,0,out.width,out.height);
    try{
      const blob=await new Promise((resolve,reject)=>out.toBlob(b=>b?resolve(b):reject(new Error()),'image/png'));
      const url=URL.createObjectURL(blob),a=document.createElement('a');a.download='爱你，陈默鑫－花池留影.png';a.href=url;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),12000);
      tell('这一刻的花池已生成图片');
    }catch{tell('此浏览器无法导出图片，可直接截屏留存');}
  };
  document.addEventListener('visibilitychange',()=>{if(document.hidden){foley.silence();cancelAnimationFrame(frame);frame=0;garden.store();}else{lastFrame=performance.now();activity();}});
  reduced.addEventListener('change',()=>{garden.calm=reduced.matches;activity();});controls();activity();
})().catch(error=>{console.error(error);const n=document.querySelector('#notice');n.textContent='花池载入中断，请刷新重试';n.classList.add('shown');});
