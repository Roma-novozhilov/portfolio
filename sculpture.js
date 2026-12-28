// Three closed curves sharing the same UV grid. The surface, lighting and
// longitudinal grooves are evaluated on the GPU.
const vertexSource = `#version 300 es
precision highp float;
in vec2 uv;
out vec3 position;
out vec3 normal;
out vec3 across;
out vec2 coord;
out float shade;
uniform vec3 rotation;
uniform float time;
uniform float scale;
uniform int form;
uniform int previous;
uniform float morph;

mat2 rotate(float angle) {
  float c = cos(angle), s = sin(angle);
  return mat2(c,s,-s,c);
}

vec3 path(float t, int shape) {
  if (shape == 0) {
    float radius = 1.06 + .53*cos(3.*t);
    return vec3(radius*vec2(cos(2.*t),sin(2.*t)), .72*sin(3.*t));
  }
  if (shape == 1) {
    return vec3(1.45*sin(t), .85*sin(2.*t), .59*cos(t));
  }
  return vec3(1.14*cos(t), 1.14*sin(t), .62*sin(3.*t));
}

vec3 surface(float t, float angle, int shape) {
  vec3 tangent = normalize(path(t+.001,shape)-path(t-.001,shape));
  vec3 a = normalize(cross(tangent,vec3(0.,0.,1.)));
  vec3 b = cross(tangent,a);
  float twist = .34*sin(t*3.+time*.36)+t+.64;
  vec2 size = vec2(.61,.302);
  if (shape == 1) {
    twist = 2.*t+time*.2;
    size = vec2(.58,.29);
  }
  if (shape == 2) {
    twist = 3.*t+.6+time*.3;
    size = vec2(.68,.24);
  }
  vec2 offset = rotate(twist) * (size * vec2(cos(angle),sin(angle)));
  return path(t,shape) + a * offset.x + b * offset.y;
}

vec3 sweep(float t, float v) {
  vec3 point = surface(t, v, form);
  if (morph < 1.) {
    point = mix(surface(t, v, previous), point, morph);
  }
  return point;
}

vec3 turn(vec3 p) {
  p.yz = rotate(rotation.x)*p.yz;
  p.xz = rotate(rotation.y)*p.xz;
  p.xy = rotate(rotation.z)*p.xy;
  return p;
}

void main() {
  vec2 angle = uv*6.2831853;
  float t = angle.x, v = angle.y;
  vec3 p = sweep(t,v);
  vec3 side = normalize(sweep(t,v+.005)-sweep(t,v-.005));
  vec3 along = normalize(sweep(t+.001,v)-sweep(t-.001,v));
  vec3 n = normalize(cross(side,along));
  float occlusion = 0.;
  for (int i=0;i<16;++i) {
    vec3 delta = path(t+(float(i)+.5)*.392699,form)-p;
    float d2 = dot(delta,delta);
    occlusion += max(0.,dot(n,delta)+.20) / (d2*d2+.05);
  }
  shade = mix(.88,exp(-occlusion*.32),smoothstep(.55,1.,morph));
  position = turn(p);
  across = turn(side);
  normal = turn(n);
  coord = uv;
  gl_Position = vec4(position.xy*scale,-.24*position.z,1.-position.z*.055);
}`;

const fragmentSource = `#version 300 es
precision highp float;
in vec3 position;
in vec3 normal;
in vec3 across;
in vec2 coord;
in float shade;
uniform float time;
out vec4 color;

float band(float x, float width) {
  float d=x/width;
  return exp(-d*d);
}

void main() {
  float t = coord.x*6.2831853;
  float v = coord.y*6.2831853;
  float grooves = (v+.085*sin(t*3.+time*.34))*114.;
  float coverage = 1.-smoothstep(2.,6.,fwidth(grooves));
  float rib = sin(grooves)*coverage;
  vec3 n = normalize(normal + across * (.038*rib+.01*sin(v*8.+sin(t*3.))));
  vec3 eye = normalize(vec3(position.xy*.055,-1.));
  vec3 r = reflect(eye,n);
  float rim = pow(1.-abs(dot(eye,n)),3.);
  float light = r.y*.79 - r.x*.45 + r.z*.13;
  float top = band(light-.52,.33)*.33 + band(light-.48,.1)*.51 +
    band(light-.59,.026)*.43 + band(light-.27,.059)*.28;
  float side = band(r.x-.81,.09)*.52 + band(r.x-.68,.024)*.5;
  float bounce = band(r.z+.78,.14)*.38;
  float silver = .94*top*smoothstep(-.74,.27,r.z)+side*smoothstep(-.7,.75,r.y)+bounce;
  float orange = r.y+.45*r.x+.18*sin(t*3.+time*.46);
  float heat = band(orange+.67,.34)*.85+band(orange+.64,.095)*1.25+
    band(orange+.87,.035)*1.1;
  heat *= (.28+.72*smoothstep(-.8,.78,r.z))*smoothstep(-1.35,.45,-position.y);
  float current = smoothstep(.1,.9,sin(2.*t-time*.65+sin(v)));
  float filaments = band(sin(v*3. + .33*sin(3.*t+time*.34)),.067)*(.27+current);
  heat += filaments*1.5 + .35*current*rim;
  vec3 steel = vec3(.061,.064,.072)+vec3(1.05,1.075,1.12)*(silver+rim*.44);
  vec3 fire = vec3(1.38,.285,.028)*heat + vec3(.27,.45,.13)*max(0.,heat-1.35);
  float texture = 1.-.58*coverage*(.5+.5*cos(grooves));
  color = vec4((steel+fire)*texture*shade,1.);
}`;

function programFor(gl) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragmentSource]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  return program;
}

function createGrid(gl, program) {
  const rows = 320, columns = 100;
  const vertices = new Float32Array((rows+1)*(columns+1)*2);
  const indices = new Uint16Array(rows*columns*6);
  let i = 0;
  for (let a=0; a<=rows; a++) {
    for (let b=0; b<=columns; b++) {
      const k = a*(columns+1)+b;
      vertices[2*k] = a/rows;
      vertices[2*k+1] = b/columns;
      if (a===rows || b===columns) continue;
      const next = k+columns+1;
      indices.set([k,k+1,next,next,k+1,next+1],i);
      i += 6;
    }
  }
  const attr = gl.getAttribLocation(program,'uv');
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);
  gl.enableVertexAttribArray(attr);
  gl.vertexAttribPointer(attr,2,gl.FLOAT,false,0,0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);
  return indices.length;
}

function renderer(canvas) {
  const gl = canvas.getContext('webgl2',{alpha:true,antialias:true});
  if (!gl) return null;
  const program = programFor(gl);
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  const count = createGrid(gl,program);
  const location = name => gl.getUniformLocation(program,name);
  const form = location("form"), time = location("time"), rotation = location("rotation"), scale = location("scale");
  const previous = location("previous"), morph = location("morph");
  return (index,elapsed,x,y,z,size,source=index,progress=1)=>{
    gl.uniform1i(previous,source);
    gl.uniform1f(morph,progress);
    gl.viewport(0,0,canvas.width,canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform1i(form,index);
    gl.uniform1f(time,elapsed);
    gl.uniform3f(rotation,x,y,z);
    gl.uniform1f(scale,size);
    gl.drawElements(gl.TRIANGLES,count,gl.UNSIGNED_SHORT,0);
  };
}

function kineticArt() {
  const artwork = document.querySelector('.artwork');
  if (!artwork) return;
  const canvas = artwork.querySelector('canvas');
  const poster = artwork.querySelector('.poster');
  const controls = document.querySelector('.art-controls');
  const playback = controls.querySelector('.playback');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const poses = [
    [-.32,.07,.83,.427],
    [.15,-.16,.52,.448],
    [-.30,-.45,.73,.461]
  ];
  let draw;
  let frame = 0, last = 0, time = 3;
  let target = 0, current = 0, previous = 0, progress = 1;
  let paused = motion.matches, visible = false;
  let drag = null, yaw = 0, pitch = 0, spinX = 0, spinY = 0;
  let pointerX = 0, pointerY = 0, tiltX = 0, tiltY = 0;

  function schedule() {
    if (frame || !draw || !visible || document.hidden) return;
    frame = requestAnimationFrame(tick);
  }

  function tick(now) {
    frame = 0;
    if (!visible || !draw) return;
    const dt = Math.min((now-last)*.001,.05);
    last = now;
    if (progress === 1 && target !== current) {
      previous = current;
      current = target;
      progress = paused ? 1 : 0;
    }
    progress = paused ? 1 : Math.min(1,progress + dt/.96);
    const fraction = progress*progress*(3-2*progress);
    if (!paused && !drag) {
      time += dt;
      const damping = Math.exp(-dt*4);
      spinY *= damping;
      spinX *= damping;
      yaw += spinY*dt;
      pitch += spinX*dt;
      const follow = 1-Math.exp(-dt*5);
      tiltX += (pointerX-tiltX)*follow;
      tiltY += (pointerY-tiltY)*follow;
    }
    const elapsed = time-3;
    const scroll = motion.matches || paused ? 0 : scrollY/innerHeight;
    const [x,y,z,size] = poses[previous].map((value,i)=>value+(poses[current][i]-value)*fraction);
    const turn = Math.sin(fraction*Math.PI);
    draw(current,time,
      x + pitch + tiltY + .28*Math.sin(elapsed*.41) + scroll*.75,
      y + yaw + tiltX + .33*Math.sin(elapsed*.29) + turn*1.25,
      z + .24*Math.sin(elapsed*.24) - scroll*.55,
      size*(1-.14*turn),previous,fraction);
    artwork.classList.add('interactive');
    if (!paused && (!drag || progress !== 1)) schedule();
  }

  function resize() {
    const width = artwork.offsetWidth;
    const pixels = Math.min(1550,Math.round(width*Math.min(2,Math.max(1.35,devicePixelRatio))));
    if (!pixels || pixels === canvas.width) return;
    canvas.width = canvas.height = pixels;
    schedule();
  }

  function change(direction) {
    target = (target+direction+poses.length)%poses.length;
    controls.querySelector('.number').textContent = String(target+1).padStart(2,'0');
    controls.querySelector('.meter i').style.transform = 'translateX('+target*100+'%)';
    if (!draw) poster.src = 'assets/loop-'+(target+1)+'.webp';
    schedule();
  }

  function setPaused(value) {
    paused = value;
    spinX = spinY = 0;
    playback.classList.toggle('paused',paused);
    playback.setAttribute('aria-label',paused ? 'Запустить анимацию' : 'Остановить анимацию');
    schedule();
  }

  function init() {
    try {
      draw = renderer(canvas);
    } catch (error) {
      console.warn('3D:',error);
      draw = null;
    }
    playback.hidden = !draw;
    if (!draw) {
      artwork.classList.remove('interactive');
      poster.src = 'assets/loop-'+(target+1)+'.webp';
      return;
    }
    resize();
    setPaused(paused);
  }

  controls.hidden = false;
  controls.querySelector('.prev').addEventListener('click',()=>change(-1));
  controls.querySelector('.next').addEventListener('click',()=>change(1));
  playback.addEventListener('click',()=>setPaused(!paused));
  motion.addEventListener('change',()=>setPaused(motion.matches));
  canvas.addEventListener('webglcontextlost',event=>{
    event.preventDefault();
    draw = null;
    playback.hidden = true;
    artwork.classList.remove('interactive');
    poster.src = 'assets/loop-'+(target+1)+'.webp';
  });
  canvas.addEventListener('webglcontextrestored',init);
  new IntersectionObserver(([entry])=>{
    visible = entry.isIntersecting;
    schedule();
  }).observe(artwork);
  new ResizeObserver(resize).observe(artwork);
  document.addEventListener('visibilitychange',schedule);
  document.addEventListener('pointermove',event=>{
    if (event.pointerType !== 'mouse' || !visible || drag) return;
    pointerX = (event.clientX/innerWidth-.5)*.45;
    pointerY = (event.clientY/innerHeight-.5)*.46;
  });
  artwork.addEventListener('pointerdown', event=>{
    if (!draw || !event.isPrimary || event.button !== 0) return;
    artwork.setPointerCapture(event.pointerId);
    artwork.classList.add('grabbing');
    drag = event;
    spinX = spinY = 0;
  });
  artwork.addEventListener('pointermove', event=>{
    if (!drag || drag.pointerId !== event.pointerId) return;
    const radians = Math.PI*1.6/artwork.offsetWidth;
    const dx = (event.clientX-drag.clientX)*radians;
    const dy = (event.clientY-drag.clientY)*radians;
    yaw += dx;
    pitch += dy;
    const rate = 1000/Math.max(12,event.timeStamp-drag.timeStamp);
    spinY = Math.max(-4,Math.min(4,dx*rate));
    spinX = Math.max(-4,Math.min(4,dy*rate));
    drag = event;
    schedule();
  });
  artwork.addEventListener('lostpointercapture',event=>{
    if (drag && event.timeStamp-drag.timeStamp > 80) spinX = spinY = 0;
    drag = null;
    artwork.classList.remove('grabbing');
    schedule();
  });
  init();
}

kineticArt();
