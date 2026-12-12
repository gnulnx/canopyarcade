import * as T from 'three'
import { createGolfer } from './golfer.js'
import { buildCove } from './cove-scene.js'
import { headlandPass,courseCamera } from './camera.js'
import { shotEffects } from './shot-effects.js'
import { isNarrows } from './narrows.js'
import { isCoastal } from './cove.js'
import { inside } from './course.js'
import { createTerrain, SEA_LEVEL } from './terrain.js'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'

import { TAU, V, clamp, random, canvasTexture, addMesh, paint, ellipsoid, rod, geometry } from './geometry.js'
export const HOLE_FLYOVER_MS = 7000
// A branching Monterey cypress silhouette, painted in layers from deep canopy to sunlit tips.
function cypressTexture(seed) {
  const r = random(seed)
  return canvasTexture(512, 512, ctx => {
    const foliage = []
    function branch(x, y, angle, length, width, depth) {
      const ex = x + Math.cos(angle) * length, ey = y + Math.sin(angle) * length
      ctx.lineWidth = width
      ctx.strokeStyle = depth > 3 ? '#4f4639' : '#64563e'
      ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + length*.08, y - length*.35, ex, ey); ctx.stroke()
      if (depth < 3) foliage.push([ex, ey, 13 + depth * 6 + r() * 14])
      if (!depth) return
      const spread = 0.42 + r() * .32
      branch(ex, ey, clamp(angle - spread, -3.25, -.32), length * (.63+r()*.14), width*.58, depth-1)
      branch(ex, ey, clamp(angle + spread, -2.8, -.15), length * (.64+r()*.15), width*.64, depth-1)
    }
    branch(257,509,-1.64+r()*.18,123,23,6)
    branch(254,445,-2.31,102,13,5)
    branch(255,425,-.89,95,15,5)
    for (const [x,y,rad] of foliage.sort((a,b)=>b[1]-a[1])) {
      for(let i=0;i<150;i++) {
        const a=r()*TAU, d=Math.sqrt(r()), px=x+Math.cos(a)*d*rad, py=y+Math.sin(a)*d*rad*.58
        const l=16+9*r()+(1-(py-y+rad*.6)/rad)*6
        ctx.fillStyle='hsl('+ (80+r()*27) +' 20% '+ l +'%)'
        ctx.beginPath(); ctx.ellipse(px,py,2+r()*5,1+r()*3.5,-.2,0,TAU); ctx.fill()
      }
    }
  })
}

function teePlaque(world,hole,height) {
  const group=new T.Group(), timber=paint('#645340'),brass=paint('#a38b56')
  const angle=Math.atan2(hole.pin.x-hole.tee.x,hole.tee.z-hole.pin.z)
  const x=hole.tee.x-4.4*Math.cos(angle)+2.3*Math.sin(angle)
  const z=hole.tee.z-4.4*Math.sin(angle)-2.3*Math.cos(angle)
  group.position.set(x,height(x,z),z);group.rotation.y=-angle+.17
  world.add(group)
  for(const dx of [-.59,.59]) addMesh(group,new T.BoxGeometry(.095,.88,.10),timber,dx,.44,0)
  addMesh(group,new T.BoxGeometry(1.65,.73,.10),brass,0,1.035,0)
  const texture=canvasTexture(768,336,ctx=>{
    ctx.fillStyle='#183c32';ctx.fillRect(0,0,768,336)
    ctx.strokeStyle='#c9ae70';ctx.lineWidth=3;ctx.strokeRect(13,13,742,310)
    ctx.fillStyle='#ecd8ad';ctx.textAlign='center';ctx.font='600 26px Georgia'
    ctx.fillText('T I D E L I N E    L I N K S',384,76,670)
    ctx.fillRect(85,100,598,2)
    ctx.font='italic 72px Georgia';ctx.fillText(hole.name,384,196,660)
    ctx.font='bold 32px sans-serif'
    ctx.fillText('PAR '+hole.par+'    ·    '+Math.round(Math.hypot(hole.pin.x-hole.tee.x,hole.pin.z-hole.tee.z))+' YD',384,264)
  })
  texture.anisotropy=8
  addMesh(group,new T.PlaneGeometry(1.61,.69),new T.MeshStandardMaterial({map:texture,roughness:.85}),0,1.035,.053)
}
function lighthouse(group,x,y,z) {
  const white=paint('#efe5ce'), red=paint('#a64b3b'), iron=paint('#3a4a4c')
  const base=V(x,y,z)
  rod(group,white,base,V(x,y+19,z),3.1,1.9,28)
  rod(group,red,V(x,y+12,z),V(x,y+14.6,z),2.37,2.24,28)
  rod(group,iron,V(x,y+19,z),V(x,y+19.6,z),2.55,2.55,28)
  rod(group,white,V(x,y+19.6,z),V(x,y+22,z),1.43,1.43,12)
  for(let i=0;i<12;i++) {
    const xx=x+Math.cos(i*TAU/12)*1.48, zz=z+Math.sin(i*TAU/12)*1.48
    rod(group,iron,V(xx,y+19.6,zz),V(xx,y+22,zz),.105)
  }
  rod(group,red,V(x,y+22,z),V(x,y+24.5,z),2.05,.18,16)
  rod(group,iron,V(x,y+24,z),V(x,y+25.5,z),.1)
  for (const dz of [2,14]) {
    addMesh(group,new T.BoxGeometry(11,3.5,6),white,x-11,y+1.75,z+dz)
    const roof = addMesh(group,new T.CylinderGeometry(1,1,11.8,3),red,x-11,y+4.4,z+dz)
    roof.rotation.z=Math.PI/2; roof.scale.set(2.9,1,4)
    for(const wx of [-3,0,3]) addMesh(group,new T.BoxGeometry(1.15,1.3,.15),iron,x-11+wx,y+2,z+dz+3)
  }
}

export function createScene(canvas) {
  const renderer = new T.WebGLRenderer({canvas, antialias:true, powerPreference:'high-performance'})
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.7))
  renderer.outputColorSpace=T.SRGBColorSpace
  renderer.toneMapping=T.ACESFilmicToneMapping
  renderer.toneMappingExposure=1.04
  const scene=new T.Scene(), camera=new T.PerspectiveCamera(51,1,.045,3200)
  scene.background=new T.Color('#b7d4da')
  scene.fog=new T.FogExp2('#b7d0cc',.0013)
  let sky,disposed=false
  function loadLinksSky() {
    new HDRLoader().load('/golf/links-sky.hdr', texture=>{
      if (disposed) {texture.dispose();return}
      sky=texture; texture.mapping=T.EquirectangularReflectionMapping
      scene.background=texture; scene.backgroundIntensity=.69; scene.backgroundRotation.y=2.8
    })
  }
  const ambient=new T.HemisphereLight('#e6f0fe','#697663',1.36)
  const sun=new T.DirectionalLight('#fff0d4',1.82); sun.position.set(-90,125,45)
  scene.add(ambient,sun)
  renderer.shadowMap.type=T.PCFShadowMap
  sun.shadow.mapSize.set(2048,2048)
  Object.assign(sun.shadow.camera,{left:-128,right:128,bottom:-85,top:85,near:1,far:420})
  sun.shadow.bias=-.0002
  scene.add(sun.target)
  const grass=new T.TextureLoader().load('/golf/grass.jpg')
  grass.wrapS=grass.wrapT=T.RepeatWrapping; grass.anisotropy=8
  const treeMaterials = []
  const shade=canvasTexture(64,64,ctx=>{
    const g=ctx.createRadialGradient(32,32,0,32,32,32)
    g.addColorStop(0,'rgba(22,30,18,.62)');g.addColorStop(.5,'rgba(22,30,18,.4)');g.addColorStop(1,'rgba(22,30,18,0)')
    ctx.fillStyle=g;ctx.fillRect(0,0,64,64)
  })
  const shadowMat=new T.MeshBasicMaterial({map:shade,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1})
  function softShadow(group,x,y,z,w,d) {
    const mesh=addMesh(group,new T.PlaneGeometry(w,d),shadowMat,x,y,z)
    mesh.rotation.x=-Math.PI/2
    return mesh
  }
  const golfer=createGolfer(scene,softShadow)
  golfer.body.traverse(o=>{if(o.isMesh && o.material!==shadowMat)o.castShadow=true})
  const ballMap=canvasTexture(256,128,ctx=>{
    ctx.fillStyle='#fffcf3';ctx.fillRect(0,0,256,128)
    for(let j=0;j<13;j++) for(let i=0;i<27;i++){
      const x=i*10+(j%2)*5,y=j*10, g=ctx.createRadialGradient(x-1,y-1,0,x,y,3.6)
      g.addColorStop(0,'#cccac0');g.addColorStop(.65,'#e4e4dc');g.addColorStop(1,'#fffff8')
      ctx.fillStyle=g;ctx.beginPath();ctx.arc(x,y,3.6,0,TAU);ctx.fill()
    }
  })
  const ballMesh=addMesh(scene,new T.SphereGeometry(.082,28,18),new T.MeshStandardMaterial({map:ballMap,roughness:.55}))
  const ballShadow=softShadow(scene,0,.04,0,.45,.30), golferShadow=softShadow(scene,0,.04,0,2.15,.80)
  const aimDots = new T.Group(); scene.add(aimDots)
  const dotMat=new T.MeshBasicMaterial({color:'#fff1b2',transparent:true,opacity:.78,depthWrite:false})
  for(let i=0;i<7;i++) {
    const dot=addMesh(aimDots,new T.CircleGeometry(.045+i*.011,14),dotMat,0,0,-1.45-i*.85)
    dot.rotation.x=-Math.PI/2
  }
  let sheltered,pass,bay, tee, renderShot, cove, pinGroup, world=null, height=()=>0, flag, ocean, flyoverPath, previousTime, previousMode, addressView=0, snap=true
  const desired=V(0,0,0), look=V(0,0,0), focus=V(0,0,0)
  const coursePoint = V(0, 0, 0), courseDirection = V(0, 0, 0)
  function clearWorld() {
    if(!world)return
    cove?.dispose()
    cove=null
    const geometries=new Set(), materials=new Set()
    world.traverse(obj=>{
      if(obj.geometry)geometries.add(obj.geometry)
      if(obj.material && !treeMaterials.includes(obj.material) && obj.material!==shadowMat)materials.add(obj.material)
    })
    geometries.forEach(g=>g.dispose())
    materials.forEach(m=>{if(m.map && m.map!==grass)m.map.dispose();m.dispose()})
    scene.remove(world)
  }
  function setHole(hole) {
    clearWorld(); world=new T.Group();scene.add(world);snap=true
    previousMode=undefined;addressView=0
    const terrain = createTerrain(hole)
    height = terrain.height
    tee = hole.tee
    sheltered=hole.layout==="kettle"
    pass=terrain.plan && headlandPass(terrain)
    bay = isNarrows(hole)
    renderShot = shotEffects(world, height)
    const feature=isCoastal(hole)
    renderer.shadowMap.enabled=sun.castShadow=feature
    const center=pass?hole.pin.z*.5:bay?-190:feature?-90:0
    sun.target.position.set(0,0,center)
    const extent=pass?Math.max(170,90-center):bay?238:128
    Object.assign(sun.shadow.camera,{left:-extent,right:extent,top:extent*.74,bottom:-extent*.74,far:pass?850:bay?680:420})
    sun.shadow.camera.updateProjectionMatrix()
    if(feature) {
      sun.position.set(170,61,center-85)
      sun.color.set('#ffdda4')
      sun.intensity=3.3
      scene.fog.density=.00096
      cove=buildCove(world,hole,terrain,grass)
    } else {
      sun.position.set(-90,125,45)
      sun.color.set('#fff0d4')
      sun.intensity=1.82
      scene.fog.density=.0013
      buildLinks(hole,terrain)
    }
    ballMesh.visible=true
    ballMesh.material.emissive.set('#000000')
    ballShadow.scale.setScalar(1)
    addMarkers(hole)
  }
  function buildLinks(hole,terrain) {
    if (!treeMaterials.length) {
      loadLinksSky()
      for(const seed of [47,81,116,207])
        treeMaterials.push(new T.SpriteMaterial({map:cypressTexture(seed),alphaTest:.20,transparent:false}))
    }
    const {tee,pin}=hole
    const path=[tee,...(hole.fairway||[]),pin]
    const cameraPath = path
      .map(({ x, z }) => V(x, 0, z))
      .filter((point, i, points) => !i || point.distanceToSquared(points[i - 1]) > 0)
    flyoverPath = new T.CatmullRomCurve3(cameraPath)
    const bounds=[...path,...hole.water,...hole.bunkers,...hole.trees,...(hole.terrain ?? [])]
    const xmin=Math.min(-222,...bounds.map(p=>p.x-(p.rx||0)-135)), xmax=Math.max(222,...bounds.map(p=>p.x+(p.rx||0)+135))
    const zmin=Math.min(...bounds.map(p=>p.z-(p.rz||0)))-175,zmax=Math.max(88,...bounds.map(p=>p.z+100))
    const r=random(331+Math.floor(Math.abs(pin.z)*11+Math.abs(pin.x)*7))
    const { edge: { shoreAt, landEnd }, landEdge, centerAt, fairwayDistance, ponds } = terrain
    const texw=1536,texh=Math.min(3072,Math.max(1024,Math.round(texw*(zmax-zmin)/(xmax-xmin))))
    const map=canvasTexture(texw,texh,ctx=>{
      ctx.scale(texw/(xmax-xmin),texh/(zmax-zmin));ctx.translate(-xmin,-zmin)
      ctx.fillStyle='#76814d';ctx.fillRect(xmin,zmin,xmax-xmin,zmax-zmin)
      const ellipse=(x,z,rx,rz)=>{ctx.beginPath();ctx.ellipse(x,z,rx,rz,0,0,TAU)}
      // Join each waypoint with a mown corridor and rounded ends.
      const corridor = width=>{
        ctx.beginPath();ctx.moveTo(tee.x,tee.z)
        path.slice(1).forEach(p=>ctx.lineTo(p.x,p.z))
        ctx.lineCap='round';ctx.lineJoin='round';ctx.lineWidth=width;ctx.stroke()
      }
      ctx.strokeStyle='#74924d';corridor(44)
      ctx.strokeStyle='#4e8441';corridor(42)
      ctx.save()
      // Intermediate composite is a mask for alternating mower passes.
      const bands=document.createElement('canvas');bands.width=texw;bands.height=texh
      const bc=bands.getContext('2d');bc.setTransform(ctx.getTransform());bc.strokeStyle='#fff';bc.lineWidth=42;bc.lineCap='round';bc.lineJoin='round'
      bc.beginPath();bc.moveTo(tee.x,tee.z);path.slice(1).forEach(p=>bc.lineTo(p.x,p.z));bc.stroke()
      bc.globalCompositeOperation='source-in';bc.fillStyle='rgba(165,195,112,.16)'
      bc.beginPath();for(let z=zmin-100;z<zmax+100;z+=19){bc.moveTo(xmin,z);bc.lineTo(xmax,z+65);bc.lineTo(xmax,z+74.5);bc.lineTo(xmin,z+9.5);bc.closePath()}bc.fill()
      ctx.setTransform(1,0,0,1,0,0);ctx.drawImage(bands,0,0);ctx.restore()
      ellipse(pin.x,pin.z,16,16);ctx.fillStyle='#65893f';ctx.fill()
      ellipse(pin.x,pin.z,15,15);ctx.fillStyle='#9eb95c';ctx.fill()
      ctx.fillStyle='#698f44';ctx.fillRect(tee.x-5,tee.z-2.2,10,6)
      ctx.fillStyle='#769950';ctx.fillRect(tee.x-4.7,tee.z-2,9.4,5.6)
      for(const b of hole.bunkers||[]) {
        ellipse(b.x,b.z,b.rx+.6,b.rz+.65);ctx.fillStyle='#686a41';ctx.fill()
        ellipse(b.x,b.z,b.rx,b.rz);ctx.fillStyle='#d8c393';ctx.fill()
        ellipse(b.x+.12,b.z+.29,b.rx*.95,b.rz*.92);ctx.fillStyle='#e6d5ab';ctx.fill()
      }
      for(const w of hole.water||[]) {
        ellipse(w.x,w.z,w.rx+.55,w.rz+.55);ctx.fillStyle='#5d7451';ctx.fill()
        ellipse(w.x,w.z,w.rx,w.rz);ctx.fillStyle='#638f93';ctx.fill()
      }
    })
    map.anisotropy=8
    const terrainMat=new T.MeshStandardMaterial({map,roughness:1,side:T.DoubleSide})
    terrainMat.onBeforeCompile=shader=>{
      shader.uniforms.detail={value:grass}
      const terrainVaryings = 'varying vec3 terrainPoint;varying float terrainUp;\n'
      shader.vertexShader=terrainVaryings+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nterrainPoint=position;terrainUp=abs(normal.y);')
      shader.fragmentShader='uniform sampler2D detail;'+terrainVaryings+shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
        float micro=dot(texture2D(detail,terrainPoint.xz*.23).rgb,vec3(.29,.59,.12));
        float broad=dot(texture2D(detail,terrainPoint.xz*.019).rgb,vec3(.29,.59,.12));
        float blades=fract(sin(dot(floor(terrainPoint.xz*360.),vec2(12.9898,78.233)))*43758.5453);
        diffuseColor.rgb*=.32+micro*1.50+broad*.37+(blades-.5)*.12*exp(-.23*length(cameraPosition-terrainPoint));
        float rock=smoothstep(.20,.54,1.-terrainUp);
        float bands=.91+.09*sin(terrainPoint.y*1.5+terrainPoint.x*.06);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.29,.24,.17)*bands*(.72+micro*.65),rock*.86);`)
    }
    const nx=Math.ceil((xmax-xmin)/2.75),nz=Math.ceil((zmax-zmin)/2.75),points=[],uvs=[],idx=[]
    for(let j=0;j<=nz;j++) for(let i=0;i<=nx;i++){
      const x=xmin+i/nx*(xmax-xmin),z=zmin+j/nz*(zmax-zmin)
      points.push(x,height(x,z),z);uvs.push(i/nx,1-j/nz)
      if(i<nx && j<nz){const a=j*(nx+1)+i;idx.push(a,a+nx+1,a+1,a+1,a+nx+1,a+nx+2)}
    }
    addMesh(world,geometry(points,idx,null,uvs),terrainMat)
    const waterMat=new T.ShaderMaterial({
      uniforms:{t:{value:0},deep:{value:new T.Color('#377f8a')},pale:{value:new T.Color('#a6c3c0')}},
      vertexShader:'varying vec3 p;void main(){p=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}',
      fragmentShader:`uniform float t;uniform vec3 deep,pale;varying vec3 p;
        void main(){vec2 a=p.xz;float d=length(cameraPosition-p);
        float wave=.5+.5*sin(a.y*1.7+a.x*.43+1.7*sin(a.x*.088)+t*.72);
        float ripple=exp(-fwidth(a.y*1.7+a.x*.43))*pow(wave,12.)*(.5+.5*sin(a.x*.3+a.y*.08+t*.36));
        vec3 col=mix(deep,pale,.18+.46*exp(-abs(a.y+220.)/156.)+.24*ripple);
        col+=vec3(.32,.31,.24)*ripple*exp(-d/650.);
        col=mix(col,vec3(.48,.62,.62),1.-exp(-d*.0011));gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }`
    })
    ocean=waterMat
    // Keep the ocean outside the shoreline so inland valleys can drop below sea level.
    function seaStrip(start, end, pair) {
      const points = [], indices = []
      const count = Math.ceil((end - start) / 2)
      for (let i = -1; i <= count + 1; i++) {
        const along = i < 0 ? -2700 : i > count ? 2700 : start + (end - start) * i / count
        const [a, b] = pair(along)
        const base = points.length / 3
        points.push(a[0], SEA_LEVEL, a[1], b[0], SEA_LEVEL, b[1])
        if (base) indices.push(base - 2, base - 1, base, base, base - 1, base + 1)
      }
      addMesh(world, geometry(points, indices), waterMat)
    }
    seaStrip(xmin, xmax, (x) => [[x, -2700], [x, landEnd(x) + 0.15]])
    seaStrip(zmin, zmax, (z) => [[2700, z], [shoreAt(z) - 0.15, z]])
    for(const w of ponds){
      const pond=addMesh(world,new T.CircleGeometry(1,64),waterMat,w.x,w.level+.02,w.z)
      pond.rotation.x=-Math.PI/2;pond.scale.set(w.rx,w.rz,1)
    }
    // Pale surf lines and exposed cliffs follow the course footprint.
    const coast=[]
    for(let x=xmin;x<shoreAt(landEnd(x));x+=2)coast.push([x,landEnd(x)])
    for(let z=landEnd(shoreAt(pin.z));z<zmax;z+=2)coast.push([shoreAt(z),z])
    const cliffPts=[],cliffColor=[],cliffIdx=[]
    coast.forEach(([x,z],i)=>{
      const beyond= z<landEnd(x)+1 ? [0,-1]:[1,0]
      const offset=2+.8*Math.sin(i*.77)
      for(let j=0;j<4;j++){
        const dist=[-.9,.05,offset,offset+2.1][j]
        cliffPts.push(x+dist*beyond[0],[.09,-.65,-4.5,-4.48][j]+(j===1?.28*Math.sin(i):0),z+dist*beyond[1])
        const col=new T.Color(['#918658','#a3977c','#746e61','#cfddd1'][j]);col.multiplyScalar(.92+.12*r());cliffColor.push(col.r,col.g,col.b)
      }
      if(i)for(let j=0;j<3;j++){const a=i*4+j;cliffIdx.push(a-4,a,a-3,a,a+1,a-3)}
    })
    addMesh(world,geometry(cliffPts,cliffIdx,cliffColor),new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,flatShading:true}))
    // Layered headlands keep a readable horizon as the player turns.
    for(let layer=0;layer<3;layer++){
      const verts=[],colors=[],indices=[]
      for(let i=0;i<=180;i++){
        const a=i*TAU/180,dist=610+layer*220
        const peak=12+layer*10+(11+layer*4)*Math.sin(a*7+layer)+7*Math.sin(a*13.1+layer)+4*Math.sin(a*29+layer)
        for(let j=0;j<3;j++) {
          const radius=dist+j*19,y=[-6,peak*.54,peak][j]
          verts.push(tee.x+Math.sin(a)*radius,y,tee.z+Math.cos(a)*radius)
          const c=new T.Color(['#7f9783','#8ea59b','#9daead'][layer]);c.multiplyScalar(.85+j*.07+r()*.06);colors.push(c.r,c.g,c.b)
        }
        if(i){let k=i*3;indices.push(k-3,k,k-2,k,k+1,k-2,k-2,k+1,k-1,k+1,k+2,k-1)}
      }
      addMesh(world,geometry(verts,indices,colors),new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}))
    }
    const landX=pin.x+37,landZ=landEnd(landX)-42
    ellipsoid(world,paint('#7e8064'),landX,-7.4,landZ,52,13,30)
    ellipsoid(world,paint('#83935e'),landX,1.4,landZ,40,5.0,22)
    lighthouse(world,landX,5.6,landZ)
    function tree(x,z,size,which) {
      const y=height(x,z),sprite=new T.Sprite(treeMaterials[which])
      sprite.center.set(.5,0);sprite.scale.set(size*1.17,size,1);sprite.position.set(x,y-.12,z);world.add(sprite)
      softShadow(world,x+size*.18,y+.045,z,size*.95,size*.49)
    }
    const inPond = (x, z) => ponds.some((pond) => inside({ x, z }, pond))
    ;(hole.trees||[]).forEach((p,i)=>tree(p.x,p.z,10+r()*5,i%4))
    for(let i=0;i<90;i++){
      const z=zmin+r()*(zmax-zmin),x=centerAt(z)-(34+r()*99)
      if(landEdge(x,z)>6 && fairwayDistance(x,z)>26 && !inPond(x,z))tree(x,z,9+r()*11,i%4)
    }
    const blades=[],bladeColors=[],bladeIndices=[]
    for(let n=0;n<7800;n++){
      const z=pin.z-45+r()*(Math.abs(pin.z-tee.z)+76),x=centerAt(z)+(r()-.5)*140
      if(landEdge(x,z)<1 || fairwayDistance(x,z)<21 || inPond(x,z))continue
      const y=height(x,z)-.08
      for(let b=0;b<7;b++){
        const bx=x+(r()-.5)*.6,bz=z+(r()-.5)*.6,h=.27+r()*.54, idx=blades.length/3
        blades.push(bx-.04,y,bz,bx+.04,y,bz,bx+.11+r()*.13,y+h,bz+.06)
        const c=new T.Color().setHSL(.125+r()*.045,.23+r()*.18,.26+r()*.18,T.SRGBColorSpace)
        bladeColors.push(c.r*.65,c.g*.65,c.b*.65,c.r,c.g,c.b,c.r*1.3,c.g*1.3,c.b*1.3);bladeIndices.push(idx,idx+1,idx+2)
      }
    }
    addMesh(world,geometry(blades,bladeIndices,bladeColors),new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}))
  }
  function addMarkers(hole) {
    const {tee,pin}=hole
    // Lacquered tee blocks and a striped flagstick frame each end of the hole.
    if(!cove)teePlaque(world,hole,height)
    const cream=paint('#fff4dd'), orange=paint('#c46838')
    for(const s of [-1,1]){
      const x=tee.x+s*3.45,z=tee.z+.12,y=height(x,z)
      rod(world,orange,V(x-.19,y+.15,z),V(x+.19,y+.15,z),.15,.15)
      rod(world,cream,V(x-.046,y+.15,z),V(x+.046,y+.15,z),.154,.154)
      softShadow(world,x+.03,y+.028,z,.6,.42)
    }
    const py=height(pin.x,pin.z)
    const cup=addMesh(world,new T.CircleGeometry(.28,32),new T.MeshBasicMaterial({color:'#243123'}),pin.x,py+.032,pin.z)
    cup.rotation.x=-Math.PI/2
    pinGroup=new T.Group()
    pinGroup.position.set(pin.x,py,pin.z)
    world.add(pinGroup)
    for(let i=0;i<6;i++) {
      rod(pinGroup,i%2?cream:orange,V(0,i*.52,0),V(0,(i+1)*.52,0),cove ? .059 : .039).castShadow=!!cove
    }
    flag=addMesh(pinGroup,new T.PlaneGeometry(1.42,.82,12,4),new T.MeshStandardMaterial({color:'#ef633f',side:T.DoubleSide,roughness:.95}),0,3.13,0)
    flag.geometry.translate(.71,-.41,0)
    if(cove) {
      flag.castShadow=true
      flag.material.dispose()
      const cloth=canvasTexture(256,144,ctx=>{
        ctx.fillStyle='#ff371b'
        ctx.fillRect(0,0,256,144)
        ctx.fillStyle='#fff7cd'
        ctx.fillRect(9,0,12,144)
        ctx.translate(136,72)
        for(let i=0;i<4;i++) {
          ctx.fillRect(-6,-36,12,72)
          ctx.rotate(Math.PI/4)
        }
      })
      flag.material=new T.MeshBasicMaterial({map:cloth,side:T.DoubleSide,toneMapped:false})
      for(const mesh of world.children) {
        if(mesh.geometry?.type==='CylinderGeometry')mesh.castShadow=true
      }
    }
  }
  function flyoverCamera(progress) {
    // Slow down over the green and frame the hazards from the side of the fairway.
    const along = Math.sin(clamp(progress, 0, 1) * Math.PI / 2)
    const descent = T.MathUtils.smoothstep(along, 0.72, 1)
    flyoverPath.getPointAt(along, coursePoint)
    flyoverPath.getTangentAt(along, courseDirection)
    flyoverPath.getPointAt(Math.min(1, along + 35 / flyoverPath.getLength()), look)
    const side = 28 - 14 * descent
    const behind = 21 - 4 * descent
    const x = coursePoint.x - courseDirection.x * behind - courseDirection.z * side
    const z = coursePoint.z - courseDirection.z * behind + courseDirection.x * side
    const foreground = Math.max(height(x, z), height(coursePoint.x, coursePoint.z), height(look.x, look.z))
    desired.set(x, foreground + 48 - 29 * descent, z)
    look.y = height(look.x, look.z) + 0.6
  }
  function render(ball, aim, time, { mode, wind, flyover, shot, fraction, club=2, swingState, elapsed=-1 }) {
    if(!world || !ball)return
    const width=canvas.clientWidth || 800,heightPx=canvas.clientHeight || 500
    if(canvas.width!==Math.floor(width*renderer.getPixelRatio()) || canvas.height!==Math.floor(heightPx*renderer.getPixelRatio()))renderer.setSize(width,heightPx,false)
    if(camera.aspect!==width/heightPx){camera.aspect=width/heightPx;camera.updateProjectionMatrix()}
    const dt=clamp(time-(previousTime??time),.001,.1)
    previousTime=time
    const dx=Math.sin(aim), dz=-Math.cos(aim), h=height(ball.x,ball.z)
    const flight=mode==='flight', y=Math.max(0,(ball.y ?? h)-h)+(ball.hop||0)
    ballMesh.position.set(ball.x,h+y+.089,ball.z)
    ballMesh.scale.setScalar(1)
    ballShadow.position.set(ball.x+.035,h+.048,ball.z+.02)
    ballShadow.visible=y<8
    const origin=shot?.from ?? ball, bearing=shot?.address ?? aim
    const ground=height(origin.x,origin.z)
    const right=Math.cos(bearing), forward=Math.sin(bearing)
    const playingClub=shot?.club ?? club
    const putt=playingClub===5
    if (shot?.air) ballMesh.position.y-=.09*(1-T.MathUtils.smoothstep(elapsed,0,200))
    golfer.body.visible=!flight || putt || Math.hypot(origin.x-ball.x,origin.z-ball.z)<18
    golferShadow.visible=golfer.body.visible
    if(golfer.body.visible){
      golfer.body.position.set(origin.x,ground,origin.z);golfer.body.rotation.y=-bearing
      golfer.update(time,dt,playingClub,swingState,shot,elapsed,(x,z)=>
        clamp(height(origin.x+right*x-forward*z,origin.z+forward*x+right*z)-ground,-.65,.65))
      golferShadow.position.set(origin.x-right*.9,ground+.045,origin.z-forward*.9)
      golferShadow.rotation.z=bearing-.25
    }
    if(!flight) {
      aimDots.position.set(ball.x,h+.05,ball.z);aimDots.rotation.y=-aim
      for (const dot of aimDots.children) {
        const distance = -dot.position.z
        dot.position.y = height(ball.x + dx * distance, ball.z + dz * distance) - h
      }
    }
    aimDots.visible=mode==='aim' && !swingState
    let fov = 51
    if(pass && mode==='flyover') fov=pass(desired,look,flyover,camera.aspect)
    else if (!cove && mode === 'flyover') flyoverCamera(flyover)
    else fov = courseCamera(desired, look, camera.aspect, height, ball, aim, mode, flyover, shot, tee,bay,pass?.pin)
    if (cove) {
      golferShadow.visible=false
      ballShadow.visible=h>0 && y<16
      ballShadow.scale.setScalar(1+Math.min(y,6)*.28)
    }
    ballMesh.material.emissive.set(flight ? '#ffffff' : cove ? '#777777' : '#000000')
    // Arc to a three-quarter view with the takeaway, then let the
    // ball pull the eye back on line. Keep a long putt in one frame.
    const smooth=T.MathUtils.smoothstep
    if(!flight) {
      const pose=mode==='aim' && (swingState || putt) ? 1 : 0
      addressView=snap ? pose : T.MathUtils.damp(addressView,pose,5.6,dt)
    }
    let view=shot?.reaction ? 1 : addressView
    if(flight) {
      const traveled=Math.hypot(ball.x-origin.x,ball.z-origin.z)
      if(!putt){
        const rise=Math.max(0,ballMesh.position.y-ground)
        view*=1-smooth(Math.max(traveled,rise*1.27),2.19,7.2)
      }
      else if(!shot.reaction)view*=1-smooth(traveled,3,16)
    }
    if(view>.001 && mode!=='flyover'){
      const portrait=1-smooth(camera.aspect,.5,1.35)
      const angle=(putt?.4:.55)*(1-portrait*.68)
      const back=(putt?4.9:5.55)+portrait*1.8
      const side=back*Math.sin(angle), depth=back*Math.cos(angle)
      const x=origin.x+right*side-forward*depth, z=origin.z+forward*side+right*depth
      const lift=putt?2.24:1.79
      const liftGaze=flight && !putt ? .48*smooth(ballMesh.position.y-ground,1.25,3.6) : 0
      const targetY=(putt?1.06:1.02)-.23*(1-smooth(heightPx,440,675))+liftGaze
      const cameraY=Math.max(ground+lift,height(x,z)+1.15)
      desired.lerp(V(x,cameraY,z),view)
      look.lerp(V(origin.x,ground+targetY,origin.z),view)
      fov=T.MathUtils.lerp(fov,(putt?43:39)+portrait*8,view)
    }
    // Leave room for the swing bar on short landscape screens.
    if (mode === 'aim' && width > heightPx)
      look.y -= .42 * (1 - smooth(heightPx, 360, 515))
    const cut=snap || mode==='flyover' || previousMode==='flyover' || flight ||
      (previousMode==='flight' && camera.position.distanceTo(desired)>16)
    if(cut){camera.position.copy(desired);focus.copy(look);snap=false}
    else{camera.position.lerp(desired,1-Math.exp(-dt*9));focus.lerp(look,1-Math.exp(-dt*9))}
    if (!cut) fov=T.MathUtils.lerp(camera.fov,fov,1-Math.exp(-dt*9))
    if (Math.abs(camera.fov-fov)>.01) {camera.fov=fov; camera.updateProjectionMatrix()}
    camera.lookAt(focus)
    ballMesh.visible=true
    if(cove) {
      const far=T.MathUtils.smoothstep(camera.position.distanceTo(pinGroup.position),25,150)
      pinGroup.scale.setScalar(1.04+far*1.33)
      flag.scale.set(1.15+far*.18,1,1.4)
      cove.update(time,wind,camera,ballMesh.position)
    }
    if (flight) {
      const unitsPerPixel = 2 * camera.position.distanceTo(ballMesh.position) * Math.tan(camera.fov*Math.PI/360) / heightPx
      ballMesh.scale.setScalar(Math.max(1, unitsPerPixel * 6 / .082))
    }
    renderShot(camera, ballMesh, shot, fraction)
    if(shot?.reaction?.sunk) {
      const drop=smooth(elapsed-shot.reaction.at,-45,90)
      ballMesh.position.y-=drop*.21
      ballShadow.visible=drop===0
      ballMesh.visible=drop<1
    }
    if(sheltered)wind={...wind,mph:wind.mph*.12}
    flag.rotation.y = Math.PI / 2 - wind.heading
    if(cove) {
      // With the wind directly up or down the line, the billow of the
      // cloth still needs to show against the trees.
      flag.rotation.y+=.15*Math.sin(time*2.4)*Math.cos(wind.heading)
    }
    const verts=flag.geometry.attributes.position
    for (let i = 0; i < verts.count; i++) {
      const x = verts.getX(i)
      if(cove) {
        const row=Math.floor(i/13)
        verts.setY(i, -row*.205+x*(.044*Math.sin(time*3.6-x*3.1)-.11*(1-wind.mph/18)))
      }
      verts.setZ(i, x * (0.035 + wind.mph * (cove ? .016 : .009)) * Math.sin(x * 5 - time * (2 + wind.mph * 0.36) + verts.getY(i) * 0.6))
    }
    verts.needsUpdate=true;flag.geometry.computeVertexNormals()
    if(!cove)ocean.uniforms.t.value=time
    renderer.render(scene,camera)
    previousMode=mode
  }
  return {setHole,render,elevationAt:(p)=>height(p.x,p.z),dispose(){
    disposed=true;sun.shadow.dispose();clearWorld();sky?.dispose();grass.dispose()
    treeMaterials.forEach(m=>{m.map.dispose();m.dispose()});shade.dispose()
    scene.traverse(o=>{o.geometry?.dispose();o.material?.dispose()});ballMap.dispose();renderer.dispose()
  }}
}
