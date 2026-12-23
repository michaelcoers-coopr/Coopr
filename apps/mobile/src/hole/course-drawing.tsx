import {View,Text} from 'react-native';
import Svg,{Circle,Polygon,Polyline,Path,Defs,Pattern,Rect} from 'react-native-svg';
import {shotMap,type CourseKey,type XY} from '@coopr/course';
import {s} from '../clubhouse';

// Only polygons supplied by the course package are filled. A line is a route, never a fairway boundary.
export function CourseDrawing({course,hole,tee}:{course:CourseKey;hole:number;tee:string}){
 const m=shotMap(course,hole,tee);
 if(!m)return <Text style={s.body}>Map unavailable</Text>;
 const rings=m.obstacles.filter(o=>o.ring.length>=3);
 const all=[...m.line,...m.green,...m.fairways.flat(),...rings.flatMap(o=>o.ring)];
 const xs=all.map(p=>p.x),ys=all.map(p=>p.y);
 const left=Math.min(...xs),top=Math.min(...ys);
 const h=Math.max(...ys)-top,w=Math.max(...xs)-left;
 const r=Math.max(h,w)/38;
 const list=(a:XY[])=>a.map(p=>p.x+','+p.y).join(' ');
 const green=m.center;
 return <View accessibilityLabel={'Hole '+hole+' map, estimated tee to green'} style={{flex:1,backgroundColor:'#123E39'}}>
 <Svg width="100%" height="100%" viewBox={[left-3*r,top-5*r,w+6*r,h+8*r].join(' ')}>
  <Defs><Pattern id="cut" patternUnits="userSpaceOnUse" width={r*2} height={r*2} patternTransform="rotate(35)">
   <Rect width={r*2} height={r*2} fill="#519663"/><Rect width={r} height={r*2} fill="#69AB74"/>
  </Pattern></Defs>
  {m.fairways.map((ring,i)=><Polygon key={i} points={list(ring)} fill="url(#cut)" stroke="#9DCC88" strokeWidth={r*.15}/>)}
  {rings.map((o,i)=><Polygon key={i} points={list(o.ring)} fill={o.kind==='water'?'#61BCFF':'#FFE6A4'} stroke="#102F32" strokeWidth={r*.2}/>)}
  {m.green.length>=3&&<Polygon points={list(m.green)} fill="#B4DF71" stroke="#EDFFCE" strokeWidth={r*.3}/>}
  <Polyline points={list(m.line)} stroke="white" strokeWidth={r*.27} strokeDasharray={[r*.85,r*.63]} fill="none"/>
  <Circle cx={m.start.x} cy={m.start.y} r={r*.85} fill="#fff" stroke="#123E39" strokeWidth={r*.3}/>
  <Path d={`M${green.x} ${green.y}v${-3.4*r}l${2.6*r} ${.8*r}l${-2.6*r} ${.8*r}`} fill="#FF5750" stroke="white" strokeWidth={r*.2}/>
 </Svg>
 <Text style={[s.body,{position:'absolute',left:10,bottom:8,backgroundColor:'#071B30',padding:5,borderRadius:8}]}>Tee plan</Text>
 </View>
}
