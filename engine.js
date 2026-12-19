/* ============================================================
   Mini3D Engine — موتور سه‌بعدی سبک و کاملاً آفلاین
   جایگزین three.min.js برای بازی دایناسور
   ============================================================ */
(function(global){
  'use strict';

  // ============ Math helpers ============
  function vec3(x, y, z){ return {x: x||0, y: y||0, z: z||0}; }

  function Mat4(){
    this.m = new Float32Array(16);
    this.identity();
  }
  Mat4.prototype.identity = function(){
    const m = this.m;
    m[0]=1; m[1]=0; m[2]=0; m[3]=0;
    m[4]=0; m[5]=1; m[6]=0; m[7]=0;
    m[8]=0; m[9]=0; m[10]=1; m[11]=0;
    m[12]=0; m[13]=0; m[14]=0; m[15]=1;
    return this;
  };
  Mat4.prototype.multiply = function(b){
    const a = this.m, out = new Float32Array(16);
    const bm = b.m;
    for(let i=0;i<4;i++){
      for(let j=0;j<4;j++){
        out[i*4+j] =
          a[i*4+0]*bm[0*4+j] +
          a[i*4+1]*bm[1*4+j] +
          a[i*4+2]*bm[2*4+j] +
          a[i*4+3]*bm[3*4+j];
      }
    }
    this.m = out;
    return this;
  };
  Mat4.prototype.perspective = function(fov, aspect, near, far){
    const f = 1.0 / Math.tan(fov * Math.PI / 360);
    const m = this.m;
    m.fill(0);
    m[0] = f / aspect;
    m[5] = f;
    m[10] = (far + near) / (near - far);
    m[11] = -1;
    m[14] = (2 * far * near) / (near - far);
    return this;
  };
  Mat4.prototype.lookAt = function(eye, target, up){
    let zx = eye.x - target.x, zy = eye.y - target.y, zz = eye.z - target.z;
    let len = Math.sqrt(zx*zx + zy*zy + zz*zz) || 1;
    zx/=len; zy/=len; zz/=len;
    let xx = up.y*zz - up.z*zy;
    let xy = up.z*zx - up.x*zz;
    let xz = up.x*zy - up.y*zx;
    len = Math.sqrt(xx*xx + xy*xy + xz*xz) || 1;
    xx/=len; xy/=len; xz/=len;
    const yx = zy*xz - zz*xy;
    const yy = zz*xx - zx*xz;
    const yz = zx*xy - zy*xx;
    const m = this.m;
    m[0]=xx; m[1]=yx; m[2]=zx; m[3]=0;
    m[4]=xy; m[5]=yy; m[6]=zy; m[7]=0;
    m[8]=xz; m[9]=yz; m[10]=zz; m[11]=0;
    m[12]=-(xx*eye.x + xy*eye.y + xz*eye.z);
    m[13]=-(yx*eye.x + yy*eye.y + yz*eye.z);
    m[14]=-(zx*eye.x + zy*eye.y + zz*eye.z);
    m[15]=1;
    return this;
  };
  Mat4.prototype.compose = function(pos, rot, scl){
    const m = this.m;
    const cx = Math.cos(rot.x), sx = Math.sin(rot.x);
    const cy = Math.cos(rot.y), sy = Math.sin(rot.y);
    const cz = Math.cos(rot.z), sz = Math.sin(rot.z);
    const sxr = scl.x, syr = scl.y, szr = scl.z;
    // R = Rz * Ry * Rx (Euler XYZ)
    m[0] = (cy*cz) * sxr;
    m[1] = (cy*sz) * sxr;
    m[2] = (-sy) * sxr;
    m[3] = 0;
    m[4] = (sx*sy*cz - cx*sz) * syr;
    m[5] = (sx*sy*sz + cx*cz) * syr;
    m[6] = (sx*cy) * syr;
    m[7] = 0;
    m[8] = (cx*sy*cz + sx*sz) * szr;
    m[9] = (cx*sy*sz - sx*cz) * szr;
    m[10] = (cx*cy) * szr;
    m[11] = 0;
    m[12] = pos.x;
    m[13] = pos.y;
    m[14] = pos.z;
    m[15] = 1;
    return this;
  };

  // ============ Color ============
  function Color(c){
    if(typeof c === 'number'){
      this.r = ((c>>16)&255)/255;
      this.g = ((c>>8)&255)/255;
      this.b = (c&255)/255;
    } else { this.r=1; this.g=1; this.b=1; }
  }
  Color.prototype.set = function(c){
    if(typeof c === 'number'){
      this.r = ((c>>16)&255)/255;
      this.g = ((c>>8)&255)/255;
      this.b = (c&255)/255;
    } else if(c && c.r !== undefined){
      this.r = c.r; this.g = c.g; this.b = c.b;
    }
    return this;
  };
  Color.prototype.setRGB = function(r,g,b){ this.r=r; this.g=g; this.b=b; return this; };
  Color.prototype.toArray = function(){ return [this.r, this.g, this.b]; };

  // ============ Geometry ============
  function BufferGeometry(){
    this.attributes = {
      position: { array: [], itemSize: 3 },
      normal:   { array: [], itemSize: 3 },
      uv:       { array: [], itemSize: 2 }
    };
    this.index = null;
  }
  BufferGeometry.prototype.setAttribute = function(name, attr){
    this.attributes[name] = attr;
    return this;
  };
  BufferGeometry.prototype.setIndex = function(arr){
    this.index = { array: arr };
    return this;
  };
  BufferGeometry.prototype.computeVertexNormals = function(){
    const pos = this.attributes.position.array;
    const idx = this.index ? this.index.array : null;
    const nrm = new Float32Array(pos.length);
    function addTri(a,b,c){
      const ax=pos[a*3], ay=pos[a*3+1], az=pos[a*3+2];
      const bx=pos[b*3], by=pos[b*3+1], bz=pos[b*3+2];
      const cx=pos[c*3], cy=pos[c*3+1], cz=pos[c*3+2];
      const ux=bx-ax, uy=by-ay, uz=bz-az;
      const vx=cx-ax, vy=cy-ay, vz=cz-az;
      const nx=uy*vz-uz*vy, ny=uz*vx-ux*vz, nz=ux*vy-uy*vx;
      nrm[a*3]+=nx; nrm[a*3+1]+=ny; nrm[a*3+2]+=nz;
      nrm[b*3]+=nx; nrm[b*3+1]+=ny; nrm[b*3+2]+=nz;
      nrm[c*3]+=nx; nrm[c*3+1]+=ny; nrm[c*3+2]+=nz;
    }
    if(idx){
      for(let i=0;i<idx.length;i+=3) addTri(idx[i], idx[i+1], idx[i+2]);
    } else {
      for(let i=0;i<pos.length/3;i+=3) addTri(i, i+1, i+2);
    }
    for(let i=0;i<nrm.length;i+=3){
      const l = Math.sqrt(nrm[i]*nrm[i]+nrm[i+1]*nrm[i+1]+nrm[i+2]*nrm[i+2]) || 1;
      nrm[i]/=l; nrm[i+1]/=l; nrm[i+2]/=l;
    }
    this.attributes.normal.array = nrm;
    return this;
  };
  BufferGeometry.prototype.computeBoundingSphere = function(){
    this.boundingSphere = { radius: 1 };
    return this;
  };

  // ============ Geometries ============
  function PlaneGeometry(w, h, ws, hs){
    BufferGeometry.call(this);
    ws = ws || 1; hs = hs || 1;
    const pos = [], nrm = [], uv = [], idx = [];
    for(let iy=0; iy<=hs; iy++){
      for(let ix=0; ix<=ws; ix++){
        const u = ix/ws, v = iy/hs;
        pos.push((u-0.5)*w, (v-0.5)*h, 0);
        nrm.push(0, 0, 1);
        uv.push(u, v);
      }
    }
    for(let iy=0; iy<hs; iy++){
      for(let ix=0; ix<ws; ix++){
        const a = iy*(ws+1)+ix;
        const b = a+1;
        const c = a+(ws+1);
        const d = c+1;
        idx.push(a, c, b, b, c, d);
      }
    }
    this.attributes.position.array = pos;
    this.attributes.normal.array = nrm;
    this.attributes.uv.array = uv;
    this.index = { array: idx };
  }
  PlaneGeometry.prototype = Object.create(BufferGeometry.prototype);

  function BoxGeometry(w, h, d){
    BufferGeometry.call(this);
    w=w||1; h=h||1; d=d||1;
    const x = w/2, y = h/2, z = d/2;
    const pos = [
      // +Z
      -x,-y, z,  x,-y, z,  x, y, z, -x, y, z,
      // -Z
       x,-y,-z, -x,-y,-z, -x, y,-z,  x, y,-z,
      // +X
       x,-y, z,  x,-y,-z,  x, y,-z,  x, y, z,
      // -X
      -x,-y,-z, -x,-y, z, -x, y, z, -x, y,-z,
      // +Y
      -x, y, z,  x, y, z,  x, y,-z, -x, y,-z,
      // -Y
      -x,-y,-z,  x,-y,-z,  x,-y, z, -x,-y, z
    ];
    const nrm = [
      0,0,1, 0,0,1, 0,0,1, 0,0,1,
      0,0,-1,0,0,-1,0,0,-1,0,0,-1,
      1,0,0, 1,0,0, 1,0,0, 1,0,0,
      -1,0,0,-1,0,0,-1,0,0,-1,0,0,
      0,1,0, 0,1,0, 0,1,0, 0,1,0,
      0,-1,0,0,-1,0,0,-1,0,0,-1,0
    ];
    const uv = [];
    for(let f=0; f<6; f++) uv.push(0,0, 1,0, 1,1, 0,1);
    const idx = [];
    for(let f=0; f<6; f++){
      const b = f*4;
      idx.push(b, b+1, b+2, b, b+2, b+3);
    }
    this.attributes.position.array = pos;
    this.attributes.normal.array = nrm;
    this.attributes.uv.array = uv;
    this.index = { array: idx };
  }
  BoxGeometry.prototype = Object.create(BufferGeometry.prototype);

  function SphereGeometry(radius, ws, hs){
    BufferGeometry.call(this);
    radius = radius || 1; ws = ws || 8; hs = hs || 6;
    const pos = [], nrm = [], uv = [], idx = [];
    for(let iy=0; iy<=hs; iy++){
      const v = iy/hs;
      const phi = v * Math.PI;
      for(let ix=0; ix<=ws; ix++){
        const u = ix/ws;
        const theta = u * Math.PI * 2;
        const nx = Math.sin(phi) * Math.cos(theta);
        const ny = Math.cos(phi);
        const nz = Math.sin(phi) * Math.sin(theta);
        pos.push(nx*radius, ny*radius, nz*radius);
        nrm.push(nx, ny, nz);
        uv.push(u, 1-v);
      }
    }
    for(let iy=0; iy<hs; iy++){
      for(let ix=0; ix<ws; ix++){
        const a = iy*(ws+1)+ix;
        const b = a+1;
        const c = a+(ws+1);
        const d = c+1;
        idx.push(a, c, b, b, c, d);
      }
    }
    this.attributes.position.array = pos;
    this.attributes.normal.array = nrm;
    this.attributes.uv.array = uv;
    this.index = { array: idx };
  }
  SphereGeometry.prototype = Object.create(BufferGeometry.prototype);

  function CylinderGeometry(rTop, rBot, h, seg){
    BufferGeometry.call(this);
    rTop = rTop===undefined?1:rTop; rBot = rBot===undefined?1:rBot;
    h = h||1; seg = seg||8;
    const pos = [], nrm = [], uv = [], idx = [];
    const half = h/2;
    // side
    for(let iy=0; iy<=1; iy++){
      const y = iy===0 ? -half : half;
      const r = iy===0 ? rBot : rTop;
      for(let ix=0; ix<=seg; ix++){
        const t = ix/seg;
        const a = t * Math.PI * 2;
        pos.push(Math.cos(a)*r, y, Math.sin(a)*r);
        nrm.push(Math.cos(a), 0, Math.sin(a));
        uv.push(t, iy);
      }
    }
    for(let ix=0; ix<seg; ix++){
      const a = ix;
      const b = ix+1;
      const c = ix+(seg+1);
      const d = c+1;
      idx.push(a, c, b, b, c, d);
    }
    // caps
    if(rTop > 0){
      const b = pos.length/3;
      pos.push(0, half, 0); nrm.push(0,1,0); uv.push(0.5,0.5);
      for(let ix=0; ix<=seg; ix++){
        const t = ix/seg, a = t*Math.PI*2;
        pos.push(Math.cos(a)*rTop, half, Math.sin(a)*rTop);
        nrm.push(0,1,0); uv.push(t, 1);
      }
      for(let ix=0; ix<seg; ix++) idx.push(b, b+1+ix, b+2+ix);
    }
    if(rBot > 0){
      const b = pos.length/3;
      pos.push(0, -half, 0); nrm.push(0,-1,0); uv.push(0.5,0.5);
      for(let ix=0; ix<=seg; ix++){
        const t = ix/seg, a = t*Math.PI*2;
        pos.push(Math.cos(a)*rBot, -half, Math.sin(a)*rBot);
        nrm.push(0,-1,0); uv.push(t, 0);
      }
      for(let ix=0; ix<seg; ix++) idx.push(b, b+2+ix, b+1+ix);
    }
    this.attributes.position.array = pos;
    this.attributes.normal.array = nrm;
    this.attributes.uv.array = uv;
    this.index = { array: idx };
  }
  CylinderGeometry.prototype = Object.create(BufferGeometry.prototype);

  function ConeGeometry(r, h, seg){ CylinderGeometry.call(this, 0, r, h, seg); }
  ConeGeometry.prototype = Object.create(CylinderGeometry.prototype);

  function CapsuleGeometry(r, len, capSeg, radSeg){
    BufferGeometry.call(this);
    r = r||0.5; len = len||1; capSeg = capSeg||4; radSeg = radSeg||8;
    const pos = [], nrm = [], uv = [], idx = [];
    const halfL = len/2;
    const rings = [];
    for(let i=0; i<=capSeg; i++){
      const phi = -Math.PI/2 + (Math.PI/2)*(i/capSeg);
      rings.push({ y: -halfL + Math.sin(phi)*r, r: Math.cos(phi)*r, ny: Math.sin(phi), nr: Math.cos(phi) });
    }
    for(let i=0; i<=capSeg; i++){
      const phi = (Math.PI/2)*(i/capSeg);
      rings.push({ y: halfL + Math.sin(phi)*r, r: Math.cos(phi)*r, ny: Math.sin(phi), nr: Math.cos(phi) });
    }
    for(let j=0; j<rings.length; j++){
      const ring = rings[j];
      for(let i=0; i<=radSeg; i++){
        const theta = (i/radSeg) * Math.PI * 2;
        pos.push(Math.cos(theta)*ring.r, ring.y, Math.sin(theta)*ring.r);
        nrm.push(Math.cos(theta)*ring.nr, ring.ny, Math.sin(theta)*ring.nr);
        uv.push(i/radSeg, j/rings.length);
      }
    }
    for(let j=0; j<rings.length-1; j++){
      for(let i=0; i<radSeg; i++){
        const a = j*(radSeg+1)+i, b = a+1, c = a+(radSeg+1), d = c+1;
        idx.push(a, c, b, b, c, d);
      }
    }
    this.attributes.position.array = pos;
    this.attributes.normal.array = nrm;
    this.attributes.uv.array = uv;
    this.index = { array: idx };
  }
  CapsuleGeometry.prototype = Object.create(BufferGeometry.prototype);

  function CircleGeometry(radius, seg){
    BufferGeometry.call(this);
    radius = radius || 1; seg = seg || 16;
    const pos = [0,0,0], nrm = [0,0,1], uv = [0.5,0.5], idx = [];
    for(let i=0; i<=seg; i++){
      const a = (i/seg)*Math.PI*2;
      pos.push(Math.cos(a)*radius, Math.sin(a)*radius, 0);
      nrm.push(0,0,1);
      uv.push(0.5 + Math.cos(a)*0.5, 0.5 + Math.sin(a)*0.5);
    }
    for(let i=0; i<seg; i++) idx.push(0, i+2, i+1);
    this.attributes.position.array = pos;
    this.attributes.normal.array = nrm;
    this.attributes.uv.array = uv;
    this.index = { array: idx };
  }
  CircleGeometry.prototype = Object.create(BufferGeometry.prototype);

  function DodecahedronGeometry(radius){
    SphereGeometry.call(this, radius||1, 6, 4);
  }
  DodecahedronGeometry.prototype = Object.create(SphereGeometry.prototype);

  // ============ Texture ============
  function CanvasTexture(canvas){
    this.image = canvas;
    this.repeat = { x: 1, y: 1, set: function(x,y){ this.x=x; this.y=y; } };
    this.wrapS = this.wrapT = 0;
    this.anisotropy = 1;
    this._glTexture = null;
  }

  // ============ Material ============
  function Material(opts){
    opts = opts || {};
    this.color = new Color(opts.color !== undefined ? opts.color : 0xffffff);
    this.map = opts.map || null;
    this.transparent = !!opts.transparent;
    this.opacity = opts.opacity !== undefined ? opts.opacity : 1;
    this.side = opts.side || 'front';
    this.type = 'basic';
    for(const k in opts){
      if(k !== 'color' && k !== 'map') this[k] = opts[k];
    }
  }
  Material.prototype._kind = 'basic';
  function MeshBasicMaterial(o){ Material.call(this, o); this._kind = 'basic'; }
  MeshBasicMaterial.prototype = Object.create(Material.prototype);
  function MeshLambertMaterial(o){ Material.call(this, o); this._kind = 'lambert'; }
  MeshLambertMaterial.prototype = Object.create(Material.prototype);
  function MeshPhongMaterial(o){ Material.call(this, o); this._kind = 'phong'; }
  MeshPhongMaterial.prototype = Object.create(Material.prototype);
  function MeshStandardMaterial(o){ Material.call(this, o); this._kind = 'standard'; }
  MeshStandardMaterial.prototype = Object.create(Material.prototype);
  function ShaderMaterial(o){
    Material.call(this, o);
    this._kind = 'shader';
    this.uniforms = o.uniforms || {};
  }
  ShaderMaterial.prototype = Object.create(Material.prototype);

  // ============ Object3D ============
  let _objId = 0;
  function Object3D(){
    this.id = _objId++;
    this.position = vec3(0,0,0);
    this.rotation = vec3(0,0,0);
    this.scale = vec3(1,1,1);
    this.children = [];
    this.parent = null;
    this.visible = true;
    this.castShadow = false;
    this.receiveShadow = false;
    this.userData = {};
    this._worldMatrix = new Mat4();
  }
  Object3D.prototype.add = function(child){
    if(child.parent) child.parent.remove(child);
    child.parent = this;
    this.children.push(child);
    return this;
  };
  Object3D.prototype.remove = function(child){
    const i = this.children.indexOf(child);
    if(i >= 0){ this.children.splice(i, 1); child.parent = null; }
    return this;
  };
  Object3D.prototype.traverse = function(cb){
    cb(this);
    for(let i=0; i<this.children.length; i++) this.children[i].traverse(cb);
  };
  Object3D.prototype.updateWorldMatrix = function(parentMatrix){
    const local = new Mat4().compose(this.position, this.rotation, this.scale);
    if(parentMatrix){
      this._worldMatrix = new Mat4().multiply(parentMatrix).multiply(local);
    } else {
      this._worldMatrix = local;
    }
    for(let i=0; i<this.children.length; i++){
      this.children[i].updateWorldMatrix(this._worldMatrix);
    }
  };
  Object3D.prototype.lookAt = function(){ /* no-op */ };

  // ============ Scene ============
  function Scene(){
    Object3D.call(this);
    this.fog = null;
    this.background = new Color(0x000000);
  }
  Scene.prototype = Object.create(Object3D.prototype);

  // ============ Mesh ============
  function Mesh(geometry, material){
    Object3D.call(this);
    this.geometry = geometry;
    this.material = material;
  }
  Mesh.prototype = Object.create(Object3D.prototype);

  // ============ Camera ============
  function PerspectiveCamera(fov, aspect, near, far){
    Object3D.call(this);
    this.fov = fov;
    this.aspect = aspect;
    this.near = near;
    this.far = far;
    this._projMatrix = new Mat4().perspective(fov, aspect, near, far);
    this._viewMatrix = new Mat4();
    this._target = { x: 0, y: 0, z: 0 };
  }
  PerspectiveCamera.prototype = Object.create(Object3D.prototype);
  PerspectiveCamera.prototype.updateProjectionMatrix = function(){
    this._projMatrix = new Mat4().perspective(this.fov, this.aspect, this.near, this.far);
  };
  PerspectiveCamera.prototype.lookAt = function(x, y, z){
    this._target = { x: x, y: y, z: z };
  };

  // ============ Lights ============
  function Light(color, intensity){
    Object3D.call(this);
    this.color = new Color(color);
    this.intensity = intensity !== undefined ? intensity : 1;
  }
  Light.prototype = Object.create(Object3D.prototype);
  function DirectionalLight(color, intensity){ Light.call(this, color, intensity); }
  DirectionalLight.prototype = Object.create(Light.prototype);
  function HemisphereLight(sky, ground, intensity){
    Light.call(this, sky, intensity);
    this.groundColor = new Color(ground);
  }
  HemisphereLight.prototype = Object.create(Light.prototype);
  function AmbientLight(color, intensity){ Light.call(this, color, intensity); }
  AmbientLight.prototype = Object.create(Light.prototype);

  // ============ Renderer ============
  function WebGLRenderer(opts){
    this.domElement = document.createElement('canvas');
    this._canvas = this.domElement;
    this._gl = this._canvas.getContext('webgl', { antialias: (opts && opts.antialias) !== false, alpha: false })
           || this._canvas.getContext('experimental-webgl');
    if(!this._gl){
      throw new Error('WebGL not supported');
    }
    this._gl.getExtension('OES_element_index_uint');
    this._pixelRatio = 1;
    this.shadowMap = { enabled: false, type: 0 };
    this._programs = {};
    this._textures = new WeakMap();
    this._buffers = new WeakMap();
    this._sunDir = [0.5, 1.0, 0.5];
    this._hemiSky = [1,1,1];
    this._hemiGround = [0.5,0.5,0.5];
    this._hemiInt = 0.5;
    this._ambient = [0,0,0];
    this._initGL();
  }
  WebGLRenderer.prototype._initGL = function(){
    const gl = this._gl;
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.clearColor(0.5, 0.7, 0.9, 1);
  };
  WebGLRenderer.prototype.setSize = function(w, h){
    this._canvas.width = Math.floor(w * this._pixelRatio);
    this._canvas.height = Math.floor(h * this._pixelRatio);
    this._canvas.style.width = w + 'px';
    this._canvas.style.height = h + 'px';
    this._width = w;
    this._height = h;
  };
  WebGLRenderer.prototype.setPixelRatio = function(r){
    this._pixelRatio = r;
    if(this._width && this._height) this.setSize(this._width, this._height);
  };
  WebGLRenderer.prototype._compileShader = function(type, src){
    const gl = this._gl;
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if(!gl.getShaderParameter(s, gl.COMPILE_STATUS)){
      console.error('Shader error:', gl.getShaderInfoLog(s));
    }
    return s;
  };
  WebGLRenderer.prototype._getProgram = function(kind){
    if(this._programs[kind]) return this._programs[kind];
    const gl = this._gl;
    let vs, fs;
    if(kind === 'basic' || kind === 'shader'){
      vs = `
        attribute vec3 aPos;
        attribute vec3 aNormal;
        attribute vec2 aUV;
        uniform mat4 uModel;
        uniform mat4 uView;
        uniform mat4 uProj;
        varying vec3 vNormal;
        varying vec2 vUV;
        varying vec3 vWorld;
        void main(){
          vec4 wp = uModel * vec4(aPos, 1.0);
          vWorld = wp.xyz;
          gl_Position = uProj * uView * wp;
          vNormal = normalize(mat3(uModel) * aNormal);
          vUV = aUV;
        }`;
      fs = `
        precision mediump float;
        uniform vec3 uColor;
        uniform float uOpacity;
        uniform sampler2D uMap;
        uniform int uUseMap;
        uniform vec3 uFogColor;
        uniform float uFogNear;
        uniform float uFogFar;
        varying vec2 vUV;
        varying vec3 vWorld;
        void main(){
          vec4 col = vec4(uColor, uOpacity);
          if(uUseMap == 1) col *= texture2D(uMap, vUV);
          float d = length(vWorld);
          float f = clamp((d - uFogNear) / (uFogFar - uFogNear), 0.0, 1.0);
          col.rgb = mix(col.rgb, uFogColor, f);
          gl_FragColor = col;
        }`;
    } else {
      // lambert/phong/standard
      vs = `
        attribute vec3 aPos;
        attribute vec3 aNormal;
        attribute vec2 aUV;
        uniform mat4 uModel;
        uniform mat4 uView;
        uniform mat4 uProj;
        varying vec3 vNormal;
        varying vec2 vUV;
        varying vec3 vWorld;
        void main(){
          vec4 wp = uModel * vec4(aPos, 1.0);
          vWorld = wp.xyz;
          gl_Position = uProj * uView * wp;
          vNormal = normalize(mat3(uModel) * aNormal);
          vUV = aUV;
        }`;
      fs = `
        precision mediump float;
        uniform vec3 uColor;
        uniform float uOpacity;
        uniform sampler2D uMap;
        uniform int uUseMap;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uSunInt;
        uniform vec3 uHemiSky;
        uniform vec3 uHemiGround;
        uniform float uHemiInt;
        uniform vec3 uFogColor;
        uniform float uFogNear;
        uniform float uFogFar;
        varying vec3 vNormal;
        varying vec2 vUV;
        varying vec3 vWorld;
        void main(){
          vec3 base = uColor;
          if(uUseMap == 1) base *= texture2D(uMap, vUV).rgb;
          vec3 n = normalize(vNormal);
          float ndl = max(dot(n, uSunDir), 0.0);
          vec3 sun = uSunColor * uSunInt * ndl;
          float h = n.y * 0.5 + 0.5;
          vec3 hemi = mix(uHemiGround, uHemiSky, h) * uHemiInt;
          vec3 col = base * (sun + hemi);
          float d = length(vWorld);
          float f = clamp((d - uFogNear) / (uFogFar - uFogNear), 0.0, 1.0);
          col = mix(col, uFogColor, f);
          gl_FragColor = vec4(col, uOpacity);
        }`;
    }
    const program = gl.createProgram();
    gl.attachShader(program, this._compileShader(gl.VERTEX_SHADER, vs));
    gl.attachShader(program, this._compileShader(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program, gl.LINK_STATUS)){
      console.error('Link error:', gl.getProgramInfoLog(program));
    }
    const info = {
      program: program,
      aPos: gl.getAttribLocation(program, 'aPos'),
      aNormal: gl.getAttribLocation(program, 'aNormal'),
      aUV: gl.getAttribLocation(program, 'aUV'),
      uModel: gl.getUniformLocation(program, 'uModel'),
      uView: gl.getUniformLocation(program, 'uView'),
      uProj: gl.getUniformLocation(program, 'uProj'),
      uColor: gl.getUniformLocation(program, 'uColor'),
      uOpacity: gl.getUniformLocation(program, 'uOpacity'),
      uMap: gl.getUniformLocation(program, 'uMap'),
      uUseMap: gl.getUniformLocation(program, 'uUseMap'),
      uFogColor: gl.getUniformLocation(program, 'uFogColor'),
      uFogNear: gl.getUniformLocation(program, 'uFogNear'),
      uFogFar: gl.getUniformLocation(program, 'uFogFar')
    };
    if(kind !== 'basic' && kind !== 'shader'){
      info.uSunDir = gl.getUniformLocation(program, 'uSunDir');
      info.uSunColor = gl.getUniformLocation(program, 'uSunColor');
      info.uSunInt = gl.getUniformLocation(program, 'uSunInt');
      info.uHemiSky = gl.getUniformLocation(program, 'uHemiSky');
      info.uHemiGround = gl.getUniformLocation(program, 'uHemiGround');
      info.uHemiInt = gl.getUniformLocation(program, 'uHemiInt');
    }
    this._programs[kind] = info;
    return info;
  };
  WebGLRenderer.prototype._getBuffers = function(geom){
    let b = this._buffers.get(geom);
    if(b) return b;
    const gl = this._gl;
    b = {};
    b.pos = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b.pos);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(geom.attributes.position.array), gl.STATIC_DRAW);
    b.nrm = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b.nrm);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(geom.attributes.normal.array), gl.STATIC_DRAW);
    if(geom.attributes.uv && geom.attributes.uv.array.length){
      b.uv = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b.uv);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(geom.attributes.uv.array), gl.STATIC_DRAW);
    }
    if(geom.index){
      b.idx = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b.idx);
      const arr = geom.index.array;
      const useUint32 = arr.length > 65535;
      b.indexType = useUint32 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, useUint32 ? new Uint32Array(arr) : new Uint16Array(arr), gl.STATIC_DRAW);
      b.count = arr.length;
    } else {
      b.count = geom.attributes.position.array.length / 3;
      b.indexType = null;
    }
    this._buffers.set(geom, b);
    return b;
  };
  WebGLRenderer.prototype._getTexture = function(tex){
    if(!tex || !tex.image) return null;
    let glTex = this._textures.get(tex);
    if(glTex) return glTex;
    const gl = this._gl;
    glTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, glTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, tex.image);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    this._textures.set(tex, glTex);
    return glTex;
  };
  WebGLRenderer.prototype.render = function(scene, camera){
    const gl = this._gl;
    const w = this._canvas.width, h = this._canvas.height;
    gl.viewport(0, 0, w, h);
    const bg = scene.background;
    gl.clearColor(bg.r, bg.g, bg.b, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // camera matrices
    const view = new Mat4().lookAt(camera.position, camera._target, {x:0, y:1, z:0});
    camera._viewMatrix = view;
    camera._projMatrix = new Mat4().perspective(camera.fov, camera.aspect, camera.near, camera.far);

    // extract lights
    let sun = null, hemi = null;
    scene.traverse(function(o){
      if(o instanceof DirectionalLight && !sun) sun = o;
      if(o instanceof HemisphereLight && !hemi) hemi = o;
    });
    const sunDir = sun ? (function(){
      const l = Math.sqrt(sun.position.x*sun.position.x + sun.position.y*sun.position.y + sun.position.z*sun.position.z) || 1;
      return [sun.position.x/l, sun.position.y/l, sun.position.z/l];
    })() : [0.5, 1, 0.5];
    const sunCol = sun ? sun.color.toArray() : [1,1,1];
    const sunInt = sun ? sun.intensity : 1;
    const hemiSky = hemi ? hemi.color.toArray() : [1,1,1];
    const hemiGnd = hemi ? hemi.groundColor.toArray() : [0.5,0.5,0.5];
    const hemiInt = hemi ? hemi.intensity : 0.5;

    const fogColor = scene.fog ? scene.fog.color.toArray() : [0.5,0.7,0.9];
    const fogNear = scene.fog ? scene.fog.near : 100;
    const fogFar = scene.fog ? scene.fog.far : 1000;

    // update world matrices
    scene.updateWorldMatrix(null);

    // render
    const self = this;
    scene.traverse(function(obj){
      if(!(obj instanceof Mesh)) return;
      if(!obj.visible) return;
      const mat = obj.material;
      if(!mat) return;
      const kind = mat._kind || 'basic';
      const info = self._getProgram(kind);
      const buf = self._getBuffers(obj.geometry);
      gl.useProgram(info.program);

      gl.uniformMatrix4fv(info.uModel, false, obj._worldMatrix.m);
      gl.uniformMatrix4fv(info.uView, false, view.m);
      gl.uniformMatrix4fv(info.uProj, false, camera._projMatrix.m);

      gl.uniform3fv(info.uColor, mat.color.toArray());
      gl.uniform1f(info.uOpacity, mat.opacity);
      const glTex = self._getTexture(mat.map);
      if(glTex){
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, glTex);
        gl.uniform1i(info.uMap, 0);
        gl.uniform1i(info.uUseMap, 1);
      } else {
        gl.uniform1i(info.uUseMap, 0);
      }
      gl.uniform3fv(info.uFogColor, fogColor);
      gl.uniform1f(info.uFogNear, fogNear);
      gl.uniform1f(info.uFogFar, fogFar);
      if(info.uSunDir){
        gl.uniform3fv(info.uSunDir, sunDir);
        gl.uniform3fv(info.uSunColor, sunCol);
        gl.uniform1f(info.uSunInt, sunInt);
        gl.uniform3fv(info.uHemiSky, hemiSky);
        gl.uniform3fv(info.uHemiGround, hemiGnd);
        gl.uniform1f(info.uHemiInt, hemiInt);
      }

      // bind attributes
      gl.bindBuffer(gl.ARRAY_BUFFER, buf.pos);
      gl.enableVertexAttribArray(info.aPos);
      gl.vertexAttribPointer(info.aPos, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf.nrm);
      gl.enableVertexAttribArray(info.aNormal);
      gl.vertexAttribPointer(info.aNormal, 3, gl.FLOAT, false, 0, 0);
      if(buf.uv){
        gl.bindBuffer(gl.ARRAY_BUFFER, buf.uv);
        gl.enableVertexAttribArray(info.aUV);
        gl.vertexAttribPointer(info.aUV, 2, gl.FLOAT, false, 0, 0);
      }

      // cull / blend
      if(mat.transparent){
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.disable(gl.DEPTH_WRITE);
      } else {
        gl.disable(gl.BLEND);
        gl.depthMask(true);
      }

      if(buf.indexType !== null){
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buf.idx);
        gl.drawElements(gl.TRIANGLES, buf.count, buf.indexType, 0);
      } else {
        gl.drawArrays(gl.TRIANGLES, 0, buf.count);
      }
    });
  };

  // ============ Constants ============
  const REVISION = '128-mini';

  // ============ Export ============
  global.THREE = {
    REVISION: REVISION,
    Scene: Scene,
    PerspectiveCamera: PerspectiveCamera,
    WebGLRenderer: WebGLRenderer,
    Mesh: Mesh,
    Object3D: Object3D,
    Color: Color,
    Vector3: vec3,
    DirectionalLight: DirectionalLight,
    HemisphereLight: HemisphereLight,
    AmbientLight: AmbientLight,
    MeshBasicMaterial: MeshBasicMaterial,
    MeshLambertMaterial: MeshLambertMaterial,
    MeshPhongMaterial: MeshPhongMaterial,
    MeshStandardMaterial: MeshStandardMaterial,
    ShaderMaterial: ShaderMaterial,
    PlaneGeometry: PlaneGeometry,
    BoxGeometry: BoxGeometry,
    SphereGeometry: SphereGeometry,
    CylinderGeometry: CylinderGeometry,
    ConeGeometry: ConeGeometry,
    CapsuleGeometry: CapsuleGeometry,
    CircleGeometry: CircleGeometry,
    DodecahedronGeometry: DodecahedronGeometry,
    BufferGeometry: BufferGeometry,
    CanvasTexture: CanvasTexture,
    RepeatWrapping: 1000,
    DoubleSide: 2,
    BackSide: 1,
    PCFSoftShadowMap: 2,
    ACESFilmicToneMapping: 4,
    sRGBEncoding: 3001,
    Fog: function(color, near, far){
      this.color = new Color(color);
      this.near = near; this.far = far;
    }
  };
})(typeof window !== 'undefined' ? window : this);
