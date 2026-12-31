// Orthographic projection of a rotating point sphere and tilted orbital tracks.
const orbit=(()=>{
  const canvas=document.getElementById('orbit');
  const ctx=canvas.getContext('2d');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const tau=2*Math.PI;
  const colors={Reachable:'#19c68d',Error:'#ff4c61',Checking:'#61acff',
    Restricted:'#bb87ff',Maintenance:'#ffaf35',Unverified:'#9da6b7'};
  const points=Array.from({length:1200},(_,i)=>{
    const y=1-2*(i+.5)/1200;
    return [Math.sqrt(1-y*y),y,i*2.39996323];
  });
  let sites=[],angle=0,frame,last=0,visible=false,paused=reduced.matches,accent;
  function circle(x,y,r,color,opacity){
    ctx.globalAlpha=opacity;
    ctx.fillStyle=color;
    ctx.beginPath();
    ctx.arc(x,y,r,0,tau);
    ctx.fill();
  }
  function draw(){
    if(!ctx||!accent)return;
    ctx.setTransform(2,0,0,2,440,240);
    ctx.clearRect(-220,-120,440,240);
    ctx.save();
    ctx.rotate(-.22);
    const nodes=sites.map((label,i)=>{
      const t=tau*i/sites.length+angle*.62;
      const z=Math.sin(t);
      return {x:Math.cos(t)*166,y:z*62,z,color:colors[label]};
    });
    function ring(front){
      ctx.beginPath();
      ctx.ellipse(0,0,166,62,0,front?0:Math.PI,front?Math.PI:tau);
      ctx.globalAlpha=front ? .55 : .25;
      ctx.lineWidth=1;
      ctx.strokeStyle=accent;
      ctx.stroke();
      for(const node of nodes){
        if((node.z>=0)!==front)continue;
        const r=Math.max(2,Math.min(5,170/sites.length))*(1+.22*node.z);
        circle(node.x,node.y,r*2.3,node.color,.19);
        circle(node.x,node.y,r+1.3,'#17253b',.85);
        circle(node.x,node.y,r,node.color,1);
        circle(node.x-r*.25,node.y-r*.32,r*.3,'white',.7);
      }
    }
    ring(false);
    const shade=ctx.createRadialGradient(-31,-38,4,0,0,88);
    shade.addColorStop(0,accent);
    shade.addColorStop(.76,'#172744');
    shade.addColorStop(1,'#081226');
    circle(0,0,87,shade,.97);
    for(const [radius,y,t] of points){
      const z=radius*Math.sin(t+angle);
      if(z<0)continue;
      const x=radius*Math.cos(t+angle);
      circle(86*x,86*y,.7+z*.65,'#defaff',.18+z*.55);
    }
    // Active sites also light up the visible hemisphere.
    for(let i=0;i<sites.length;i++){
      const [r,y,t]=points[(i*457+600)%points.length];
      const z=r*Math.sin(t+angle);
      if(z<0)continue;
      const x=86*r*Math.cos(t+angle);
      circle(x,86*y,6,colors[sites[i]],.23);
      circle(x,86*y,2.6,colors[sites[i]],1);
    }
    ring(true);
    ctx.restore();
  }
  function animate(now){
    if(now-last>=32){
      angle+=Math.min(60,now-last)*.00026;
      last=now;
      draw();
    }
    frame=requestAnimationFrame(animate);
  }
  function sync(){
    cancelAnimationFrame(frame);
    if(visible&&!document.hidden&&!paused&&ctx)frame=requestAnimationFrame(animate);
    draw();
  }
  let startX,startAngle;
  canvas.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0)return;
    canvas.setPointerCapture(e.pointerId);
    startX=e.clientX;
    startAngle=angle;
    paused=true;
    sync();
  };
  canvas.onpointermove=e=>{
    if(!canvas.hasPointerCapture(e.pointerId))return;
    angle=startAngle+(e.clientX-startX)*tau/canvas.clientWidth;
    draw();
  };
  canvas.onlostpointercapture=()=>{paused=reduced.matches;sync()};
  reduced.onchange=()=>{paused=reduced.matches;sync()};
  document.addEventListener('visibilitychange',sync);
  new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;sync()}).observe(canvas);
  return {
    setTheme(){accent=getComputedStyle(canvas).getPropertyValue('--accent').trim();draw()},
    setSites(states){sites=states;draw()}
  };
})();
