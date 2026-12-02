'use strict';

function pondRandom(seed) {
  return () => {seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
}
const clamp = (n,low,high) => Math.min(high,Math.max(low,n));

class PetalGarden {
  constructor(atlas) {
    this.atlas=atlas;this.strokes=[];this.userPetals=[];this.glyphs=[];this.drift=[];this.scattered=false;this.scatterMix=0;this.writing=false;this.transition=null;this.calm=false;this.heartTime=0;
    try {
      const raw=JSON.parse(localStorage.getItem('moxin.pond.strokes.v1')||'[]');
      if(Array.isArray(raw))this.strokes=raw.slice(0,48).filter(s=>s && Number.isFinite(s.x)&&Number.isFinite(s.y)&&[0,1,2].includes(s.hue)&&Array.isArray(s.dots)&&s.dots.length<=700&&s.dots.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)));
      this.scattered=localStorage.getItem('moxin.pond.loose.v1')==='1';
    } catch {}
  }
  store() {
    try{localStorage.setItem('moxin.pond.strokes.v1',JSON.stringify(this.strokes));localStorage.setItem('moxin.pond.loose.v1',this.scattered?'1':'0');return true;}catch{return false;}
  }
  resize(w,h) {
    this.w=w;this.h=h;this.unit=Math.min(w,h);
    this.transition=null;this.makeHeartPath();this.makeLetters();this.rebuildWriting();
    const r=pondRandom(39172);
    this.drift=Array.from({length:w<h?45:83},(_,i)=>{
      const p=this.make(r()*w,r()*h,3.5+r()*4,Math.floor(r()*7),r);
      p.bloom=i%14===0;p.size*=p.bloom?2.6:1;p.loose=true;return p;
    });
  }
  make(x,y,size,row,r) {
    return {x,y,hx:x,hy:y,tx:x,ty:y,vx:0,vy:0,size,row,phase:r()*Math.PI*2,angle:r()*12,spin:0,loose:false,fold:0,landing:0,arcTime:0};
  }
  makeHeartPath(){
    // Equal arc-length sampling avoids piles of petals at the two cusps.
    const width=Math.min(this.w*.83,this.h*.93),height=width*(this.w<this.h?.96:.81);
    const cx=this.w*.5,cy=this.h*(this.w<this.h?.48:.47),samples=[],lengths=[0];
    this.heartX=cx;this.heartY=cy;this.heartWidth=width;
    for(let i=0;i<=720;i++){
      const t=i*Math.PI/360,x=cx+width*.5*Math.sin(t)**3;
      const y=cy+height*(-13*Math.cos(t)+5*Math.cos(2*t)+2*Math.cos(3*t)+Math.cos(4*t)-2.5)/29;
      samples.push([x,y]);
      if(i)lengths.push(lengths[i-1]+Math.hypot(x-samples[i-1][0],y-samples[i-1][1]));
    }
    this.heart=new Float32Array(512*4);
    let j=1;
    for(let i=0;i<512;i++){
      const d=i/512*lengths[720];while(j<720 && lengths[j]<d)j++;
      const a=samples[j-1],b=samples[j],seg=lengths[j]-lengths[j-1]||1,u=(d-lengths[j-1])/seg;
      this.heart.set([a[0]+(b[0]-a[0])*u,a[1]+(b[1]-a[1])*u,(b[1]-a[1])/seg,-(b[0]-a[0])/seg],i*4);
    }
  }
  heartPoint(p,phase,breath){
    const f=((phase%1+1)%1)*512,i=(f|0)*4,j=(i+4)%this.heart.length,u=f-(f|0),path=this.heart;
    const x=path[i]+u*(path[j]-path[i]),y=path[i+1]+u*(path[j+1]-path[i+1]);
    const nx=path[i+2]+u*(path[j+2]-path[i+2]),ny=path[i+3]+u*(path[j+3]-path[i+3]);
    p.tx=x+(x-this.heartX)*breath+nx*p.margin;
    p.ty=y+(y-this.heartY)*breath+ny*p.margin;
  }
  makeLetters() {
    const w=this.w,h=this.h, mask=document.createElement('canvas');
    mask.width=w;mask.height=h;const c=mask.getContext('2d',{willReadFrequently:true});
    c.textAlign='left';c.textBaseline='alphabetic';const r=pondRandom(9248);
    const narrow=w/h<.93;
    const big=narrow?Math.min(w*.267,h*.175):Math.min(w*.146,h*.275);
    const small=big*(narrow?.54:.54);
    const length=(s,px)=>{c.font=px+'px PondInk, KaiTi, serif';return c.measureText(s).width;};
    const nameWidth=length('陈默鑫',big), prefixWidth=length('爱你，',small);
    const groups=[];
    const nameX=narrow?(w-nameWidth)/2:(w-nameWidth-prefixWidth)/2+prefixWidth;
    function textGroup(text,size,x,y,light){c.clearRect(0,0,w,h);c.fillStyle='#fff';c.font=size+'px PondInk, KaiTi, serif';c.fillText(text,x,y);groups.push({mask:c.getImageData(0,0,w,h).data,size,light});}
    if(narrow){textGroup('爱你，',small,w*.21,h*.424,true);textGroup('陈默鑫',big,nameX,h*.568,false);}
    else{const baseline=h*.50+big*.31;textGroup('爱你，',small,nameX-prefixWidth,baseline-big*.11,true);textGroup('陈默鑫',big,nameX,baseline,false);}
    const out=[];
    for(const g of groups){
      const step=Math.max(1.12,g.size*.0215);
      for(let y=0;y<h;y+=step){
        for(let x=r()*step*.72;x<w;x+=step){
          const jx=Math.round(x+(r()-.5)*step*.41),jy=Math.round(y+(r()-.5)*step*.41);
          if(jx<0||jy<0||jx>=w||jy>=h||g.mask[(jy*w+jx)*4+3]<90)continue;
          const wash=.51+.27*Math.sin(jx/g.size*2.6-jy/g.size*4.5)+.60*(r()-.5);
          const row=g.light?(wash>.61?5:wash<.28?6:4):(wash>.85?6:wash>.57?2:wash>.33?0:3);
          const p=this.make(jx,jy,Math.max(2.1,step*(1.9+r()*.84)),row,r);
          p.bloom=!g.light && r()<.016;if(p.bloom)p.size*=1.42;
          const sameSide=p.hx/this.w+.33*(r()-.5)>.5?1:-1;
          p.lane=r()<.14?-sameSide:sameSide;
          p.rim=p.lane*.5*r();
          const skirt=r()<.16?2.15:1;
          p.margin=(r()+r()+r()-1.5)*this.heartWidth*.022*skirt;
          const shine=.5+.5*Math.cos((p.rim+.20)*Math.PI*2);
          const light=shine+.43*(r()-.5);
          p.rimShade=light>1.08?5:light>.92?2:light>.63?0:light>.33?1:3;
          p.rimFlower=r()<(.017+.035*shine**4);
          p.driftRate=(.0011+.0013*r())*(r()<.78?1:-1);
          if(this.scattered){this.heartPoint(p,p.rim,0);p.x=p.tx;p.y=p.ty;}
          out.push(p);
        }
      }
    }
    this.glyphs=out;this.scatterMix=this.scattered?1:0;
  }
  arrive() {
    for(const p of this.glyphs){
      const flow=.5+.5*Math.sin(p.hx/this.w*8+p.hy/this.h*5);
      const reach=(.18+.82*flow)*(.5+.5*Math.cos(p.phase))**2*this.unit*.16;
      p.x-=reach;p.y+=Math.sin(p.phase+.6)*reach*.58;
      p.vx=.018*reach;p.spin=reach*.003;
    }
  }
  disperse(on) {
    this.scattered=on;if(on)this.heartTime=0;this.transition={time:0,end:0};
    for(const p of this.glyphs){
      p.fromX=p.x;p.fromY=p.y;
      if(on)this.heartPoint(p,p.rim,0);else{p.tx=p.hx;p.ty=p.hy;}
      const dx=p.tx-p.x,dy=p.ty-p.y,distance=Math.hypot(dx,dy)||1;
      // Neighbouring petals share a turning path. Their release times follow
      // the phrase, while slightly different settling times keep it organic.
      const sweep=clamp(p.hx/this.w*.85+p.hy/this.h*.15,0,1);
      p.delay=this.calm?0:(on?.63:1.08)*sweep+.12*(1+Math.sin(p.phase));
      p.duration=this.calm?.16:(on?1.38:1.20)+.58*distance/this.unit+.15*Math.cos(p.phase);
      const bend=Math.min(this.unit*.135,distance*.34)*p.lane;
      p.curveX=-dy/distance*bend;p.curveY=dx/distance*bend;
      this.transition.end=Math.max(this.transition.end,p.delay+p.duration);
    }
    this.store();
  }
  beginStroke(x,y,hue) {
    if(this.strokes.length>=48||this.userPetals.length>=3300)return null;
    const stroke={x:x/this.w,y:y/this.h,hue,dots:[]};this.strokes.push(stroke);
    this.addInk(stroke,x,y);return stroke;
  }
  inkPetal(stroke,index) {
    const p=stroke.dots[index],r=pondRandom((index+7)*997+(this.strokes.indexOf(stroke)+1)*6443);
    const x=stroke.x*this.w+p[0]*this.unit,y=stroke.y*this.h+p[1]*this.unit;
    const rows=[[0,1,2,3],[4,5,6],[7,8]][stroke.hue];
    const size=clamp(this.unit*.014,4,10)*(index===0?1.65:.83+r()*.37);
    const result=this.make(x+(r()-.5)*size*.33,y+(r()-.5)*size*.33,size,rows[Math.floor(r()*rows.length)],r);
    result.bloom=index===0 || (index%14===0);return result;
  }
  addInk(stroke,x,y) {
    if(stroke.dots.length>=700||this.userPetals.length>=3300)return false;
    stroke.dots.push([+((x-stroke.x*this.w)/this.unit).toFixed(5),+((y-stroke.y*this.h)/this.unit).toFixed(5)]);
    const fresh=this.inkPetal(stroke,stroke.dots.length-1);
    if(!this.calm){fresh.landing=.42+.08*Math.sin(fresh.phase);fresh.arcTime=fresh.landing;fresh.spin=.09*Math.cos(fresh.phase);}
    this.userPetals.push(fresh);return true;
  }
  rebuildWriting(){this.userPetals=[];for(const s of this.strokes)for(let i=0;i<s.dots.length;i++)this.userPetals.push(this.inkPetal(s,i));}
  undo(){if(!this.strokes.length)return;this.strokes.pop();this.rebuildWriting();this.store();}
  push(x,y,dx,dy,force) {
    const radius=clamp(this.unit*.14,39,86);
    for(const list of [this.glyphs,this.drift,this.userPetals])for(const p of list){
      const ax=p.x-x,ay=p.y-y,d=Math.hypot(ax,ay);
      if(d>=radius)continue;
      const q=(1-d/radius)**1.5*force;
      p.vx+=q*(ax/(d||1)*2.1+clamp(dx,-20,20)*.26);p.vy+=q*(ay/(d||1)*2.1+clamp(dy,-20,20)*.26);
      p.spin+=q*(ax>0?.23:-.23);
    }
  }
  advance(current,t,dt,calm,onLanding) {
    const step=dt*33;
    this.scatterMix+=((this.scattered?1:0)-this.scatterMix)*(1-Math.exp(-dt*3.6));
    if(this.transition)this.transition.time+=dt;
    if(this.scattered&&!this.transition&&!calm)this.heartTime+=dt;
    const beat=calm?0:.010*(.5-.5*Math.cos(this.heartTime*1.76))**3;

    for(const list of [this.glyphs,this.drift,this.userPetals]){
      const user=list===this.userPetals,free=list===this.drift,glyph=list===this.glyphs;
      const released=glyph&&this.scattered;
      const spring=user?.032:free?.0032:released?.010:.018;
      const drag=Math.exp(-dt*(free?2.9:user?6.9:5.8));
      for(const p of list){
        if(released&&!this.transition)this.heartPoint(p,p.rim+p.driftRate*this.heartTime,beat);
        const bob=calm?0:free?5:released?1.55:user?.30:.18;
        let tx=p.tx+Math.sin(t*.27+p.phase)*bob,ty=p.ty+Math.cos(t*.22+p.phase*1.7)*bob;
        let follow=spring,flight=0;
        if(glyph && this.transition){
          const u=clamp((this.transition.time-p.delay)/p.duration,0,1),v=u*u*(3-2*u);
          flight=4*v*(1-v);
          if(this.scattered)this.heartPoint(p,p.rim-p.lane*(.07+.04*Math.sin(p.phase))*(1-v),0);
          tx=p.fromX+(p.tx-p.fromX)*v+p.curveX*flight;
          ty=p.fromY+(p.ty-p.fromY)*v+p.curveY*flight;
          follow=calm?.22:.095;
        }
        current.sample(p.x,p.y);
        const mass=1+.28*Math.sin(p.phase),sensitivity=free?.085:user?.020:.049;
        p.vx=(p.vx+((tx-p.x)*follow+current.u*sensitivity*mass)*step)*drag;
        p.vy=(p.vy+((ty-p.y)*follow+current.v*sensitivity*mass)*step)*drag;
        p.x+=p.vx*step;p.y+=p.vy*step;
        const breeze=(current.v*.0012-current.u*.0008)*mass;
        p.angle+=(p.spin+breeze+flight*.15*Math.sin(p.phase))*step;p.spin*=Math.exp(-dt*3.1);
        const roll=calm?0:Math.min(1,flight+Math.abs(breeze)*2+Math.abs(p.spin)*.37);
        p.fold=roll*.5*(1+Math.sin(p.angle*.63+p.phase));
        if(p.landing>0){
          p.landing=Math.max(0,p.landing-dt);if(!p.landing && p.bloom && onLanding)onLanding(p);
        }
      }
    }
    if(this.transition && this.transition.time>this.transition.end+.25){this.transition=null;return true;}
    return false;
  }
  draw(ctx,bloom) {
    for(const list of [this.drift,this.glyphs,this.userPetals]){
      const dispersed=list===this.glyphs?this.scatterMix:0;
      ctx.globalAlpha=1-dispersed*((this.writing || this.strokes.length > 0) ? .52 : .06);
      for(const p of list){
        const drop=p.landing>0?p.landing/p.arcTime:0;
        const lift=drop*drop*Math.min(23,this.unit*.045);
        const unfurl=p.bloom && drop>0?1-.44*drop:1;
        const floatingFlower=p.rimFlower && dispersed>.68;
        const bloomScale=floatingFlower?1+dispersed*.91:1;
        const s=Math.max(2,Math.round(p.size*(1+dispersed*.09)*bloomScale*unfurl));
        const shade=dispersed>(.5+.20*Math.sin(p.phase))?p.rimShade:p.row;
        const x=Math.round(p.x-s*.5+drop*Math.sin(p.phase)*5),y=Math.round(p.y-s*.5-lift);
        if(drop>.08){ctx.fillStyle='rgba(13,43,54,.29)';ctx.fillRect(Math.round(p.x-s*.28+2),Math.round(p.y+2),Math.max(2,s*.6),2);}

        if(p.bloom || floatingFlower){const tile=shade>=7?2:shade>=4?1:0;ctx.drawImage(bloom,tile*30,0,30,30,x,y,s,s);continue;}
        const direction=((Math.round(p.angle)%12)+12)%12;
        const face=drop>.55?2:p.fold>.61?2:p.fold>.26?1:0;
        ctx.drawImage(this.atlas,direction*16,(shade+9*face)*16,16,16,x,y,s,s);
      }
    }
    ctx.globalAlpha=1;
  }
}
