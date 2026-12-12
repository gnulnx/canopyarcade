import {survey,surveys} from './headland.js'
import {isNarrows} from './narrows.js'
import { coveEdge, narrowsEdge, isCoastal, isCove, teeRadius, sandRadius, cutsFor } from './cove.js'
const point = ([x,z]) => ({ x,z })
const trap = ([x,z,rx,rz]) => ({ x,z,rx,rz })
const contour = ([kind, x, z, rx, rz, height]) => ({ kind, x, z, rx, rz, height })
export const TERRAIN_LIMIT = 32
export const TERRAIN_SIZE = { min: 8, max: 120 }
export const TERRAIN_HEIGHT = { min: 1, max: 70 }
export const TERRAIN_KINDS = ['hill', 'valley', 'rolls']
function hole(name, par, pin, path, bunkers, water, trees, terrain = [], tee = [0,0]) {
  return { name, par, tee: point(tee), pin: point(pin), fairway: path.map(point),
    bunkers: bunkers.map(trap), water: water.map(trap), trees: trees.map(point), terrain: terrain.map(contour) }
}
export const stormbreak = {
  name: 'Stormbreak Cove',
  holes: [{
    ...hole('Stormbreak Cove', 3, [0,-155], [[-25,-122],[-19,-144]],
      [[-27,-163,9,3.5],[-45,-138,4,7]], [],
      [[-52,-130],[-49,-157],[-38,-172],[-23,-179],[-11,-178],[-6,-182],[1,-179],[6,-177],[12,-181]]),
    layout: 'stormbreak',
  }],
}
export const narrows = {
  ...hole('The Narrows',4,[44,-362],[[-61,-138],[-73,-205],[-42,-260],[18,-300]],
    [[-88,-174,8,13],[-50,-225,8,11],[-69,-259,14,7],[-22,-244,15,17],[4,-248,7,15],
     [40,-281,8,13],[22,-350,7,14],[55,-341,7,8],[48,-383,11,5]],
    [],[[-111,-159],[-106,-221],[-95,-238],[-52,-304],[-27,-326],[-18,-341],
        [10,-366],[22,-386],[37,-396],[56,-392],[61,-381]]),
  layout:'narrows',
}
export const tideline = {name:'Tideline Links',holes:[stormbreak.holes[0],narrows,...Array.from(surveys.values(),p=>p.hole)]}
export const coastalNine = {
  name: 'Coastal Nine',
  holes: [
    hole('Lighthouse Run',4,[12,-345],[[-12,-95],[-17,-190],[10,-273]],[[21,-181,11,17],[-12,-318,10,14],[33,-342,9,12]],[[60,-230,28,54]], [[-44,-80],[-58,-94],[45,-117],[-57,-245]], [
      ['rolls',-18,-145,63,116,9], ['hill',-48,-218,56,85,25], ['hill',8,-343,54,60,14],
    ]),
    hole('Salt Marsh',3,[-19,-151],[[0,-50],[-14,-111]],[[7,-147,10,13],[-32,-128,9,8]],[[9,-73,32,22]], [[-45,-65],[42,-125],[-64,-134]], [
      ['valley',-7,-71,62,61,12], ['hill',-23,-157,54,62,20],
    ]),
    hole('The Long Reach',5,[48,-465],[[-22,-110],[-34,-209],[14,-320],[49,-398]],[[5,-201,12,20],[25,-398,10,18]],[[64,-281,32,45]], [[42,-76],[-64,-208],[-53,-225],[72,-371]], [
      ['hill',11,-227,52,70,33], ['valley',-30,-271,46,82,16], ['rolls',36,-375,64,105,13],
    ]),
    hole('Gull Rock',4,[-50,-302],[[17,-73],[34,-158],[-15,-239]],[[13,-202,12,15],[-31,-294,11,13]], [[-47,-164,30,42]], [[-42,-80],[63,-163],[65,-183]], [
      ['hill',-33,-130,57,85,39], ['hill',70,-162,58,82,24], ['valley',26,-190,45,60,12], ['hill',-60,-324,65,52,12],
    ]),
    hole('Harbour Mouth',3,[20,-187],[[1,-64],[11,-131]],[[1,-172,9,12],[38,-179,10,14]], [[46,-104,29,32]], [[-37,-83],[-46,-99],[67,-164]], [
      ['hill',0,5,71,60,26], ['valley',26,-100,62,71,11], ['hill',18,-197,56,34,11],
    ]),
    hole('Homeward Sound',5,[-12,-489],[[30,-106],[51,-202],[20,-306],[-15,-401]],[[15,-193,12,20],[8,-463,11,13]], [[-38,-306,30,51]], [[65,-92],[83,-181],[-59,-382],[-46,-419]], [
      ['rolls',45,-165,76,110,15], ['valley',12,-302,81,72,20], ['hill',-12,-458,69,100,26],
    ]),
    hole('Switchback Quarry',4,[62,-337],[[-75,-101],[-75,-205],[12,-267],[48,-291]],
      [[-65,-176,16,17],[39,-288,13,14],[86,-332,10,16]], [[-4,-228,21,31]], [[-90,-129],[-113,-193],[22,-241],[41,-310]], [
        ['hill',6,-137,62,94,58], ['valley',-69,-179,46,75,17], ['hill',52,-325,62,68,27],
      ], [-13,0]),
    hole('Needle Point',3,[46,-172],[[16,-60],[29,-115]],
      [[23,-168,10,14],[65,-182,8,12]], [[29,-117,42,22]], [[-30,-61],[-38,-102],[78,-129]], [
        ['hill',-14,4,82,83,51], ['valley',27,-105,82,50,25], ['hill',50,-177,52,47,18],
      ], [-12,0]),
    hole('Breaker’s Stair',5,[46,-521],[[6,-96],[-35,-197],[-22,-299],[24,-366],[48,-437]],
      [[-8,-161,15,19],[-48,-248,12,18],[62,-378,15,20],[19,-482,12,15],[66,-514,10,13]],
      [[36,-216,37,52],[-54,-372,28,35]], [[-62,-129],[-60,-298],[75,-348],[83,-478]], [
        ['hill',-14,-119,74,83,20], ['valley',-23,-230,81,57,16], ['hill',-25,-296,83,82,35],
        ['rolls',31,-401,77,80,11], ['hill',47,-519,89,102,53],
      ]),
  ]
}
export function blankHole(i) {
  return hole('Hole ' + i, 4,[0,-300],[[0,-100],[0,-200]],[],[],[])
}
export const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z)
export const bearing = (a,b) => Math.atan2(b.x-a.x,a.z-b.z)
export function validCourse(c) {
  const name = s => typeof s === 'string' && s.trim().length > 0 && s.length <= 50
  const pos = p => p && Number.isFinite(p.x) && Math.abs(p.x)<=180 && Number.isFinite(p.z) && p.z>=-550 && p.z<=45
  const area = p => pos(p) && [p.rx,p.rz].every(v=>Number.isFinite(v)&&v>=1&&v<=80)
  const list = (v,check) => Array.isArray(v) && v.length<=32 && v.every(check)
  const terrain = (p) => pos(p) && TERRAIN_KINDS.includes(p.kind) &&
    [p.rx, p.rz].every((v) => Number.isFinite(v) && v >= TERRAIN_SIZE.min && v <= TERRAIN_SIZE.max) &&
    Number.isFinite(p.height) && p.height >= TERRAIN_HEIGHT.min && p.height <= TERRAIN_HEIGHT.max
  return c && name(c.name) && Array.isArray(c.holes) && c.holes.length>=1 && c.holes.length<=18 &&
    c.holes.every(h=>h && name(h.name) && Number.isInteger(h.par) && h.par>=3 && h.par<=5 && pos(h.pin) && pos(h.tee) &&
      (!survey(h) || (distance(h.tee,survey(h).hole.tee)===0 && distance(h.pin,survey(h).hole.pin)===0 && h.par===survey(h).par)) &&
      (!isNarrows(h) || (distance(h.tee,narrows.tee)===0 && distance(h.pin,narrows.pin)===0 &&
        h.par===4 && !h.water?.length && !h.terrain?.length)) &&
      (!isCove(h) || (distance(h.tee,stormbreak.holes[0].tee) === 0 &&
        distance(h.pin,stormbreak.holes[0].pin) === 0 && h.par === 3 && !h.water?.length && !h.terrain?.length)) &&
      distance(h.tee,h.pin)>=8 && list(h.fairway,pos) && list(h.trees,pos) && list(h.water,area) && list(h.bunkers,area) &&
      (h.terrain === undefined || (Array.isArray(h.terrain) && h.terrain.length <= TERRAIN_LIMIT && h.terrain.every(terrain))) &&
      ![h.pin,h.tee].some(p=>h.water.some(a=>inside(p,a))))
}
export const inside = (p,a) => ((p.x-a.x)/a.rx)**2+((p.z-a.z)/a.rz)**2<1
function segmentDistance(p,a,b) {
  const dx=b.x-a.x,dz=b.z-a.z
  const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.z-a.z)*dz)/(dx*dx+dz*dz||1)))
  return Math.hypot(p.x-a.x-t*dx,p.z-a.z-t*dz)
}
// A continuous coastal envelope follows every segment, including east-west bends
// and double-backs. Placed hazards and their full editor footprints stay inland.
export function coastline(h) {
  if(survey(h))return survey(h).edge
  if (isNarrows(h)) return narrowsEdge
  if (isCove(h)) return coveEdge
  const path=[h.tee,...h.fairway,h.pin]
  const features=[...h.bunkers,...h.water,...h.trees,...(h.terrain ?? [])]
  const north=Math.min(...path.map(p=>p.z),...features.map(p=>p.z-(p.rz||0)))
  return {
    shoreAt(z) {
      let x=-Infinity
      for(let i=0;i<path.length;i++){
        const a=path[i],b=path[i+1]
        x=Math.max(x,a.x-.65*Math.abs(z-a.z))
        if(b && (z-a.z)*(z-b.z)<=0 && b.z!==a.z)
          x=Math.max(x,a.x+(b.x-a.x)*(z-a.z)/(b.z-a.z))
      }
      const coast=x+57+8*Math.sin(z*.038)+6*Math.sin(z*.085)
      return features.reduce((edge,p)=>Math.max(edge,p.x+(p.rx||1)+8-.65*Math.max(0,Math.abs(z-p.z)-(p.rz||1))),coast)
    },
    landEnd(x) {return north-38-8*Math.sin(x*.028)-9*Math.sin(x*.092)}
  }
}
export function lie(h,p,edge=coastline(h)) {
  if(p.x>edge.shoreAt(p.z) || p.z<edge.landEnd(p.x) || h.water.some(a=>inside(p,a))) return 'Water'
  if (isCoastal(h)) {
    const {apronRadius,greenRadius}=cutsFor(h)
    const {x,z} = p
    if (teeRadius(x,z) <= 1) return 'Tee'
    if (greenRadius(x,z) <= 1) return 'Green'
    if (h.bunkers.some(b => sandRadius(x,z,b) <= 1)) return 'Bunker'
    return apronRadius(x,z) <= 1 ? 'Fairway' : 'Rough'
  }
  if(distance(h.pin,p)<15) return 'Green'
  if(distance(h.tee,p)<6) return 'Tee'
  if(h.bunkers.some(a=>inside(p,a))) return 'Bunker'
  const path=[h.tee,...h.fairway,h.pin]
  return path.slice(1).some((b,i)=>segmentDistance(p,path[i],b)<21)?'Fairway':'Rough'
}
