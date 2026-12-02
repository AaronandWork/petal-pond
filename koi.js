'use strict';

class KoiSchool {
  constructor(skins){
    this.skins=skins;this.random=pondRandom(28175);this.tile=144;this.count=3;
    this.atlas=document.createElement('canvas');this.atlas.width=this.tile*3;this.atlas.height=this.tile;
    this.ctx=this.atlas.getContext('2d');this.ctx.imageSmoothingEnabled=false;
    this.rects=new Float32Array(12);this.depths=new Float32Array(3);
  }
  resize(w,h){
    this.w=w;this.h=h;this.unit=Math.min(w,h);
    const size=clamp(this.unit*.194,45,135);this.box=size*1.38;
    const start=[[.30,.69,-.38,1],[.70,.27,2.78,.82],[.49,.21,1.93,.65]];
    this.fish=start.map(([x,y,heading,s],i)=>({
      x:x*w,y:y*h,heading,yawRate:0,length:size*s,phase:i*2.2,depth:.30+i*.14,
      speed:this.unit*.021,alarm:0,targetX:(.62-.15*i)*w,targetY:(.53+.08*i)*h,until:4+i,
      headings:new Float32Array(23).fill(heading),tailX:x*w,tailY:y*h,lastBeat:0
    }));
    this.paint();
  }
  startle(x,y,power,time){
    for(const [i,f] of this.fish.entries()){
      const dx=f.x-x,dy=f.y-y,r=this.unit*.26,d=Math.hypot(dx,dy);if(d>r)continue;
      const alarm=Math.min(1.6,power*(1-d/r));
      if(alarm>f.alarm*.75){
        const side=i%2?1:-1;
        f.targetX=clamp(f.x+(dx-side*.23*dy)/(d||1)*r,.12*this.w,.89*this.w);
        f.targetY=clamp(f.y+(dy+side*.23*dx)/(d||1)*r,.14*this.h,.85*this.h);
        f.until=time+2.1;f.alarm=Math.max(f.alarm,alarm);
      }
    }
  }
  update(dt,time,field,current){
    for(const [i,f] of this.fish.entries()){
      if(time>f.until||Math.hypot(f.targetX-f.x,f.targetY-f.y)<this.unit*.07){
        f.targetX=(.14+this.random()*.74)*this.w;f.targetY=(.19+this.random()*.60)*this.h;
        f.until=time+5+this.random()*6;
      }
      let dx=f.targetX-f.x,dy=f.targetY-f.y;
      for(const other of this.fish){
        if(other===f)continue;
        const ax=f.x-other.x,ay=f.y-other.y,dist=Math.hypot(ax,ay);
        if(dist<f.length*.9){const avoid=(1-dist/(f.length*.9))*3;dx+=ax*avoid;dy+=ay*avoid;}
      }
      const desired=Math.atan2(dy,dx),delta=Math.atan2(Math.sin(desired-f.heading),Math.cos(desired-f.heading));
      const yaw=clamp(delta*1.6,-.76-f.alarm,.76+f.alarm);
      f.yawRate+=(yaw-f.yawRate)*(1-Math.exp(-dt*3.8));f.heading+=f.yawRate*dt;
      const beat=.5+.5*Math.sin(time*1.25+i*2),drive=.57+.68*beat*beat;
      f.alarm*=Math.exp(-dt*1.28);
      const targetSpeed=this.unit*((.020+.002*i)*drive+.092*f.alarm);
      f.speed+=(targetSpeed-f.speed)*(1-Math.exp(-dt*(targetSpeed>f.speed?5.3:1.65)));
      f.x=clamp(f.x+Math.cos(f.heading)*f.speed*dt,.1*this.w,.90*this.w);
      f.y=clamp(f.y+Math.sin(f.heading)*f.speed*dt,.12*this.h,.85*this.h);
      f.phase+=dt*(2.55+drive*1.7+f.alarm*5.2);
      const targetDepth=.30+i*.13+.12*Math.sin(time*.52+i)+f.alarm*.24;
      f.depth+=(targetDepth-f.depth)*(1-Math.exp(-dt*1.4));f.headings[0]=f.heading;
      for(let j=1;j<f.headings.length;j++){
        const diff=f.headings[j-1]-f.headings[j];
        f.headings[j]+=Math.atan2(Math.sin(diff),Math.cos(diff))*(1-Math.exp(-dt*(40-j*.45)));
      }
      const halfBeat=Math.floor(f.phase/Math.PI);
      if(halfBeat!==f.lastBeat){
        f.lastBeat=halfBeat;const sign=halfBeat%2?1:-1,nx=-Math.sin(f.heading)*sign,ny=Math.cos(f.heading)*sign;
        field.disturb(f.tailX/this.w,f.tailY/this.h,.11+f.alarm*.17,1.8);
        current.wake(f.tailX,f.tailY,nx,ny,6+f.alarm*13,f.length*.24);
      }
    }
    this.paint();
  }
  paint(){
    const c=this.ctx,tile=this.tile,s=tile/this.box;
    c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,this.atlas.width,tile);
    for(const [i,f] of this.fish.entries()){
      const img=this.skins[i],bones=f.headings.length-1,seg=f.length/bones,bodyHeight=f.length*img.height/img.width;
      let x=Math.cos(f.heading)*f.length*.44,y=Math.sin(f.heading)*f.length*.44;
      this.rects.set([f.x/this.w,f.y/this.h,this.box/this.w,this.box/this.h],i*4);
      this.depths[i]=f.depth;
      for(let j=0;j<bones;j++){
        const u=(j+.5)/bones,swim=Math.sin(f.phase-u*6.1);
        const a=f.headings[j]+swim*(.025+.50*u*u)*(1+f.alarm*.46);
        const cos=Math.cos(a),sin=Math.sin(a),sourceX=Math.floor((1-(j+1)/bones)*img.width);
        const width=Math.max(1,Math.floor((1-j/bones)*img.width)-sourceX);
        c.setTransform(cos*s,sin*s,-sin*s,cos*s,i*tile+tile*.5+x*s,tile*.5+y*s);
        const fin=1-Math.min(1,Math.abs(u-.39)/.19);
        const sway=fin*(.15*Math.sin(f.phase*.78)+.15*f.yawRate),top=bodyHeight*.24,bottom=bodyHeight*.24,core=bodyHeight-top-bottom;
        const margin=Math.round(img.height*.24);
        c.drawImage(img,sourceX,0,width,margin,-seg-.18,-core*.5-top*(1+sway),seg+.55,top*(1+sway)+.24);
        c.drawImage(img,sourceX,margin,width,img.height-2*margin,-seg-.18,-core*.5,seg+.55,core+.22);
        c.drawImage(img,sourceX,img.height-margin,width,margin,-seg-.18,core*.5,seg+.55,bottom*(1-sway));
        x-=cos*seg;y-=sin*seg;
      }
      f.tailX=f.x+x;f.tailY=f.y+y;
    }
    c.setTransform(1,0,0,1,0,0);
  }
  drawFallback(ctx,bank){
    for(const [i,f] of this.fish.entries()){
      ctx.globalAlpha=.92-f.depth*.35;
      ctx.drawImage(this.atlas,i*this.tile,0,this.tile,this.tile,f.x-this.box/2,f.y-this.box/2,this.box,this.box);
    }
    ctx.globalAlpha=1;
    if(bank){
      const scale=Math.max(this.w/bank.width,this.h/bank.height),width=bank.width*scale,height=bank.height*scale;
      ctx.globalCompositeOperation='destination-out';ctx.drawImage(bank,(this.w-width)/2,(this.h-height)/2,width,height);ctx.globalCompositeOperation='source-over';
    }
  }
}
