'use strict';

class WaveField {
  resize(width, height) {
    this.width = Math.max(50,Math.min(174,Math.round(width / 5.5)));
    this.height = Math.max(40,Math.min(160,Math.round(height / 5.5)));
    const cells = this.width * this.height;
    this.front = new Float32Array(cells);
    this.back = new Float32Array(cells);
    this.bytes = new Uint8Array(cells).fill(128);
  }
  disturb(x, y, strength, spread = 2.5) {
    const cx = x * (this.width-1), cy = y * (this.height-1);
    for (let j=Math.max(1,Math.floor(cy-spread)); j<=Math.min(this.height-2,Math.ceil(cy+spread)); j++) {
      for (let i=Math.max(1,Math.floor(cx-spread)); i<=Math.min(this.width-2,Math.ceil(cx+spread)); i++) {
        const d = Math.hypot(i-cx,j-cy) / spread;
        if (d<1) this.front[j*this.width+i] += strength * (.5+.5*Math.cos(Math.PI*d));
      }
    }
  }
  step() {
    const w=this.width, h=this.height, now=this.front, next=this.back;
    for (let y=1;y<h-1;y++) {
      const end=y*w+w-1;
      for(let i=y*w+1;i<end;i++) {
        const v = ((now[i-1]+now[i+1]+now[i-w]+now[i+w])*.5-next[i])*.981;
        next[i]=v; this.bytes[i]=Math.max(0,Math.min(255,Math.round(128+v*62)));
      }
    }
    this.front=next;this.back=now;
  }
  slope(x,y) {
    const i=Math.max(1,Math.min(this.width-2,Math.round(x*(this.width-1))));
    const j=Math.max(1,Math.min(this.height-2,Math.round(y*(this.height-1))))*this.width+i;
    return [this.front[j-1]-this.front[j+1],this.front[j-this.width]-this.front[j+this.width]];
  }
}

class PondWater {
  constructor(canvas) {
    this.canvas=canvas;
    this.gl=canvas.getContext('webgl',{alpha:true,antialias:false,depth:false,stencil:false,preserveDrawingBuffer:true,powerPreference:'low-power'});
    if (!this.gl) {this.flat=canvas.getContext('2d');return;}
    try {this.prepare();} catch {this.gl=null;}
    canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();this.lost=true;});
    canvas.addEventListener('webglcontextrestored',()=>{this.lost=false;try{this.prepare();if(this.image)this.setImage(this.image,this.bank);}catch{this.gl=null;}});
  }
  prepare() {
    const gl=this.gl;
    const vertex='attribute vec2 pos; varying vec2 uv; void main(){uv=vec2(pos.x*.5+.5,.5-pos.y*.5); gl_Position=vec4(pos,0.,1.);}';
    const fragment=`precision highp float;
      varying vec2 uv;
      uniform sampler2D art,field,bank,fish;
      uniform vec2 fieldCell,coverScale;
      uniform vec4 fishRect[3],pads[5],sway[5];
      uniform vec3 fishDepth;
      uniform float clock,idle;
      vec4 skin(vec2 pos,vec4 rect,float idx){
        vec2 q=(pos-rect.xy)/rect.zw+.5;
        if(min(q.x,q.y)<.0 || max(q.x,q.y)>1.)return vec4(0.);
        return texture2D(fish,vec2((idx+clamp(q.x,.002,.998))/3.,q.y));
      }
      void main(){
        vec2 artUV=(uv-.5)*coverScale+.5;
        vec2 sceneUV=artUV;
        for(int i=0;i<5;i++){
          vec2 delta=artUV-pads[i].xy;
          vec2 q=delta/pads[i].zw;
          float influence=1.-smoothstep(.52,1.,dot(q,q));
          vec2 turn=vec2(-delta.y*sway[i].w,delta.x/sway[i].w)*sway[i].z;
          sceneUV-=influence*(turn+sway[i].xy);
        }
        float mask=texture2D(bank,sceneUV).a;
        float left=texture2D(field,uv-vec2(fieldCell.x,0.)).r,right=texture2D(field,uv+vec2(fieldCell.x,0.)).r;
        float up=texture2D(field,uv-vec2(0.,fieldCell.y)).r,down=texture2D(field,uv+vec2(0.,fieldCell.y)).r;
        vec2 normal=vec2(left-right,up-down);
        float phase=clock*.58;
        vec2 r=vec2(sin(uv.y*48.+sin(uv.x*13.+phase*.41)+phase),cos(uv.x*31.+uv.y*11.-phase*.69));
        vec2 breeze=r*.00088*idle;
        vec2 refractUV=normal*.025+breeze;
        vec3 original=texture2D(art,sceneUV).rgb;
        vec2 padBend=breeze*.52+normal*.003;
        float pads=step(.56,uv.x)*step(.46,uv.y)*smoothstep(.005,.09,original.g-original.b);
        vec3 base=texture2D(art,sceneUV+coverScale*mix(refractUV,padBend*pads,mask)).rgb;
        float liquid=1.-mask;
        float edge=texture2D(bank,sceneUV-vec2(.0017,.0028)).a;
        base*=1.-.21*edge*liquid;
        for(int i=0;i<3;i++){
          vec4 rect=fishRect[i];
          if(abs(uv.x-rect.x)<rect.z*.57 && abs(uv.y-rect.y)<rect.w*.57){
            float depth=fishDepth[i];
            vec2 lens=uv+refractUV*(.65+depth);
            vec4 shade=skin(lens-rect.zw*vec2(.030,.050)*(.7+depth),rect,float(i));
            base*=1.-liquid*shade.a*(.23-depth*.12);
            vec4 koi=skin(lens,rect,float(i));
            float movingLight=sin(uv.x*56.+uv.y*96.+r.x*2.-phase);
            vec3 submerged=mix(koi.rgb*vec3(.94,.98,.97),base,.13+depth*.32);
            submerged+=vec3(.055,.075,.065)*pow(max(0.,movingLight),5.)*idle;
            base=mix(base,submerged,koi.a*liquid*.97);
          }
        }
        float facing=dot(normal,vec2(.67,.74));
        float light=max(0.,facing),dark=max(0.,-facing);
        float strands=pow(max(0.,sin(uv.x*34.+uv.y*69.+2.5*r.x-phase*.27)),14.);
        float shafts=smoothstep(.11,.85,uv.x)*(1.-smoothstep(.04,.94,uv.y));
        base+=liquid*(vec3(.64,.87,.78)*light-vec3(.21,.32,.33)*dark
                      +vec3(.039,.062,.048)*strands*shafts*(.35+idle*.65));
        gl_FragColor=vec4(base,1.);
      }`;
    const make=(type,source)=>{const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error('Water shader failed');return s;};
    const program=gl.createProgram();gl.attachShader(program,make(gl.VERTEX_SHADER,vertex));gl.attachShader(program,make(gl.FRAGMENT_SHADER,fragment));gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error('Water material unavailable');
    gl.useProgram(program);this.program=program;
    const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
    const p=gl.getAttribLocation(program,'pos');gl.enableVertexAttribArray(p);gl.vertexAttribPointer(p,2,gl.FLOAT,false,0,0);
    this.uniform={};
    for(const n of ['art','field','bank','fish','fishRect[0]','pads[0]','sway[0]','fishDepth','fieldCell','coverScale','clock','idle'])this.uniform[n]=gl.getUniformLocation(program,n);
    function texture(unit,filter){gl.activeTexture(gl.TEXTURE0+unit);const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,filter);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,filter);return t;}
    this.artTexture=texture(0,gl.NEAREST);this.waveTexture=texture(1,gl.LINEAR);
    this.bankTexture=texture(2,gl.LINEAR);this.fishTexture=texture(3,gl.NEAREST);this.fishWidth=0;
    gl.uniform1i(this.uniform.bank,2);gl.uniform1i(this.uniform.fish,3);gl.uniform1i(this.uniform.art,0);gl.uniform1i(this.uniform.field,1);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);this.gridSize='';
  }
  setImage(image,bank){
    if(this.image!==image || !this.plants){
      const wide=image.width>image.height;
      const spots=wide?[[.121,.34,.079,.108],[.951,.079,.079,.14],[.970,.395,.059,.077],[.815,.844,.158,.200],[.918,.641,.111,.149]]
                      :[[.925,.708,.102,.063],[.831,.771,.118,.070],[.708,.918,.152,.084],[.897,.866,.125,.091],[.958,.333,.062,.035]];
      this.pads=new Float32Array(spots.flat());this.sway=new Float32Array(20);
      this.plants=spots.map(([x,y,rx,ry],i)=>({x,y,rx,ry,dx:0,dy:0,angle:0,vx:0,vy:0,spin:0,phase:i*1.73,k:12+i*2.7}));
    }
    this.image=image;this.bank=bank;const gl=this.gl;if(!gl||this.lost)return;
    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,this.artTexture);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,image);
    gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,this.bankTexture);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,bank);
  }
  updatePlants(field,current,dt,time,calm){
    if(!this.image)return;
    const w=this.canvas.width,h=this.canvas.height,aspect=this.image.width/this.image.height;
    const sx=Math.min(1,w/h/aspect),sy=Math.min(1,aspect*h/w);
    this.plants.forEach((p,i)=>{
      const x=(p.x-.5)/sx+.5,y=(p.y-.5)/sy+.5;
      current.sample((x+p.rx*.27/sx)*w,(y-p.ry*.12/sy)*h);
      const [wx,wy]=field.slope(x+p.rx*.22/sx,y-p.ry*.21/sy);
      const drift=calm?0:1.2+.3*i,phase=.62*time+p.phase;
      const aimX=clamp(current.u*.084+wx*9,-7,7)+Math.sin(phase)*drift;
      const aimY=clamp(current.v*.075+wy*10,-7,7)+Math.sin(phase*.88+p.phase)*drift*.72;
      const twist=clamp((current.u-current.v)*.0008+(wx-wy)*.09,-.10,.10)+Math.sin(phase*.71)*drift*.010;
      const damp=Math.exp(-dt*3.8);
      p.vx=(p.vx+(aimX-p.dx)*p.k*dt)*damp;p.vy=(p.vy+(aimY-p.dy)*p.k*dt)*damp;
      p.spin=(p.spin+(twist-p.angle)*p.k*.8*dt)*damp;
      p.dx+=p.vx*dt;p.dy+=p.vy*dt;p.angle+=p.spin*dt;
      this.sway.set([p.dx/w*sx,p.dy/h*sy,p.angle,1/aspect],i*4);
    });
  }
  drawFlat(){
    const c=this.flat,im=this.image;if(!c||!im)return;
    const w=this.canvas.width,h=this.canvas.height,m=Math.max(w/im.width,h/im.height);
    const cw=im.width*m,ch=im.height*m,l=(w-cw)/2,t=(h-ch)/2;
    c.imageSmoothingEnabled=false;c.drawImage(im,l,t,cw,ch);
    for(const p of this.plants){
      if(Math.abs(p.dx)+Math.abs(p.dy)+Math.abs(p.angle)*30<.18)continue;
      const x=l+p.x*cw,y=t+p.y*ch;c.save();c.beginPath();c.ellipse(x,y,p.rx*cw,p.ry*ch,0,0,2*Math.PI);c.clip();
      c.translate(x+p.dx,y+p.dy);c.rotate(p.angle);c.drawImage(im,l-x,t-y,cw,ch);c.restore();
    }
  }
  draw(field,clock,idle,school) {
    const gl=this.gl;if(!gl){this.drawFlat();return;}if(!this.image||this.lost)return;
    const w=this.canvas.width,h=this.canvas.height,screen=w/h,art=this.image.width/this.image.height;
    gl.viewport(0,0,w,h);gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,this.waveTexture);
    const key=field.width+'x'+field.height;
    if(key!==this.gridSize){gl.texImage2D(gl.TEXTURE_2D,0,gl.LUMINANCE,field.width,field.height,0,gl.LUMINANCE,gl.UNSIGNED_BYTE,field.bytes);this.gridSize=key;}
    else gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,field.width,field.height,gl.LUMINANCE,gl.UNSIGNED_BYTE,field.bytes);
    gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,this.fishTexture);
    if(this.fishWidth!==school.atlas.width){
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,school.atlas);this.fishWidth=school.atlas.width;
    }else gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,gl.RGBA,gl.UNSIGNED_BYTE,school.atlas);
    gl.uniform4fv(this.uniform['pads[0]'],this.pads);gl.uniform4fv(this.uniform['sway[0]'],this.sway);
    gl.uniform4fv(this.uniform['fishRect[0]'],school.rects);gl.uniform3fv(this.uniform.fishDepth,school.depths);
    gl.uniform2f(this.uniform.fieldCell,1/field.width,1/field.height);
    gl.uniform2f(this.uniform.coverScale,Math.min(1,screen/art),Math.min(1,art/screen));
    gl.uniform1f(this.uniform.clock,clock%1024);gl.uniform1f(this.uniform.idle,idle?1:0);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
  }
  capture(ctx,w,h) {
    if((this.flat || this.gl && !this.lost) && this.image){ctx.drawImage(this.canvas,0,0,w,h);return;}
    if(this.image){const scale=Math.max(w/this.image.width,h/this.image.height);
      const sw=w/scale,sh=h/scale;ctx.drawImage(this.image,(this.image.width-sw)/2,(this.image.height-sh)/2,sw,sh,0,0,w,h);}
  }
}
