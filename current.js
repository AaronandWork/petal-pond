'use strict';

// Transport surface velocity separately from the vertical ripples. A wake can
// carry a petal after the bright crest has already travelled past it.
class SurfaceCurrent {
  resize(w,h) {
    this.w=w;this.h=h;this.cols=Math.max(24,Math.round(w/16));this.rows=Math.max(20,Math.round(h/16));
    this.sx=this.cols/w;this.sy=this.rows/h;
    const n=this.cols*this.rows;
    this.x=new Float32Array(n);this.y=new Float32Array(n);this.nextX=new Float32Array(n);this.nextY=new Float32Array(n);
    this.u=0;this.v=0;
  }
  sample(x,y) {
    const gx=clamp(x*this.sx,0,this.cols-1.001),gy=clamp(y*this.sy,0,this.rows-1.001);
    const col=gx|0,row=gy|0,i=row*this.cols+col,j=i+this.cols,fx=gx-col,fy=gy-row;
    this.u=(this.x[i]*(1-fx)+this.x[i+1]*fx)*(1-fy)+(this.x[j]*(1-fx)+this.x[j+1]*fx)*fy;
    this.v=(this.y[i]*(1-fx)+this.y[i+1]*fx)*(1-fy)+(this.y[j]*(1-fx)+this.y[j+1]*fx)*fy;
  }
  step(dt) {
    const fade=Math.exp(-dt*1.28);
    for(let row=1;row<this.rows-1;row++)for(let col=1;col<this.cols-1;col++){
      const i=row*this.cols+col;
      this.sample(col/this.sx-this.x[i]*dt,row/this.sy-this.y[i]*dt);
      this.nextX[i]=(this.u*.97+(this.x[i-1]+this.x[i+1]+this.x[i-this.cols]+this.x[i+this.cols])*.0075)*fade;
      this.nextY[i]=(this.v*.97+(this.y[i-1]+this.y[i+1]+this.y[i-this.cols]+this.y[i+this.cols])*.0075)*fade;
    }
    [this.x,this.nextX]=[this.nextX,this.x];[this.y,this.nextY]=[this.nextY,this.y];
  }
  wake(x,y,dx,dy,strength,radius) {
    const length=Math.hypot(dx,dy),tx=length>0?dx/length:0,ty=length>0?dy/length:0;
    const left=Math.max(1,Math.floor((x-radius*1.7)*this.sx)),right=Math.min(this.cols-2,Math.ceil((x+radius*1.7)*this.sx));
    const top=Math.max(1,Math.floor((y-radius*1.7)*this.sy)),bottom=Math.min(this.rows-2,Math.ceil((y+radius*1.7)*this.sy));
    for(let j=top;j<=bottom;j++)for(let i=left;i<=right;i++){
      const ax=(i/this.sx-x)/radius,ay=(j/this.sy-y)/radius;
      let u=ax,v=ay;
      if(length>0){
        const along=ax*tx+ay*ty,side=ay*tx-ax*ty;
        const curl=Math.exp(-((along+.50)**2+(.78-Math.abs(side))**2)*2.8)*Math.sign(side);
        u=tx*.82-ay*curl*1.9+ax*.21;v=ty*.82+ax*curl*1.9+ay*.21;
      }
      const envelope=Math.exp(-(ax*ax+ay*ay)*1.56)*strength,k=j*this.cols+i;
      this.x[k]=clamp(this.x[k]+u*envelope,-220,220);this.y[k]=clamp(this.y[k]+v*envelope,-220,220);
    }
  }
}

class SurfaceMarks {
  constructor(){this.rings=[];this.drops=[];this.trail=[];this.random=pondRandom(814);}
  tap(x,y,energy,unit,calm){
    this.ring(x,y,energy);
    if(calm||energy<.66)return;
    const count=Math.min(8,Math.round(energy*4));
    for(let i=0;i<count;i++){
      const r=this.random,a=Math.PI*2*(i+r()*.72)/count,s=(.025+r()*.046)*unit;
      this.drops.push({x,y,vx:Math.cos(a)*s,vy:Math.sin(a)*s*.74,age:0,life:.20+r()*.19,size:.85+r()*1.1});
    }
    if(this.drops.length>42)this.drops.splice(0,this.drops.length-42);
  }
  ring(x,y,power){this.rings.push({x,y,age:0,power,phase:this.random()*6.28});if(this.rings.length>25)this.rings.shift();}
  stroke(x,y,dx,dy,energy,join){
    const length=Math.hypot(dx,dy);if(length<1)return;
    this.trail.push({x,y,nx:-dy/length,ny:dx/length,age:0,energy,join});
    if(this.trail.length>85)this.trail.shift();
  }
  update(dt,field,w,h){
    for(const r of this.rings)r.age+=dt;
    for(const v of this.trail)v.age+=dt;
    for(const d of this.drops){
      d.x+=d.vx*dt;d.y+=d.vy*dt;d.age+=dt;
      if(d.age>=d.life){this.ring(d.x,d.y,.24);field.disturb(d.x/w,d.y/h,.105,1.5);}
    }
    this.rings=this.rings.filter(r=>r.age<1.65);this.trail=this.trail.filter(v=>v.age<1.05);this.drops=this.drops.filter(d=>d.age<d.life);
  }
  draw(c,unit) {
    const scale=clamp(unit/560,.58,1.45);c.lineWidth=scale*.84;
    for(const r of this.rings){
      for(let band=0;band<2;band++){
        const age=r.age-band*.13;if(age<0)continue;
        const radius=(3+age*53)*scale,a=Math.min(1,r.power)*(1-age/1.7)**2;
        c.beginPath();c.strokeStyle='rgba(184,232,219,'+a*.50+')';
        c.ellipse(r.x,r.y,radius,radius*.84,r.phase*.07,r.phase+age*.20,r.phase+Math.PI*1.3);c.stroke();
        c.beginPath();c.strokeStyle='rgba(17,57,64,'+a*.55+')';
        c.ellipse(r.x,r.y+1,radius*1.04,radius*.85,r.phase*.07,r.phase+Math.PI*1.22,r.phase+Math.PI*1.97);c.stroke();
      }
    }
    for(let i=1;i<this.trail.length;i++){
      const a=this.trail[i-1],b=this.trail[i];if(!b.join)continue;
      const strength=(1-b.age/1.05)**2*Math.min(1,b.energy);
      for(const side of [-1,1]){
        const offset=p=>side*(1.6+p.age*24)*(0.65+p.energy*.38)*scale;
        c.strokeStyle=side<0?'rgba(208,243,220,'+strength*.51+')':'rgba(125,214,208,'+strength*.39+')';
        c.beginPath();c.moveTo(a.x+a.nx*offset(a),a.y+a.ny*offset(a));c.lineTo(b.x+b.nx*offset(b),b.y+b.ny*offset(b));c.stroke();
      }
    }
    for(const d of this.drops){
      const t=d.age/d.life,lift=4*t*(1-t)*d.life*46*scale,s=Math.max(1,Math.round(d.size*scale));
      c.fillStyle='rgba(14,43,51,.35)';c.fillRect(d.x+2,d.y+2,s+1,1);
      c.fillStyle='#8ac4c3';c.fillRect(Math.round(d.x),Math.round(d.y-lift),s,s+1);
      c.fillStyle='#e4f3db';c.fillRect(Math.round(d.x),Math.round(d.y-lift),1,1);
    }
  }
}
