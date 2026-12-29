import './secure-store-mock';
import {beforeEach,describe,expect,it,vi} from 'vitest';
const db=vi.hoisted(()=>({device:null as string|null,legacy:null as string|null,shadow:null as string|null,landing:new Map<string,string>(),openFails:false,queryFails:false,writes:0,opens:0}));
vi.mock('expo-sqlite',()=>({openDatabaseSync:()=>{
 db.opens++;if(db.openFails)throw Error('open denied');
 return {execSync:()=>{},getFirstSync:(sql:string,key?:string)=>{if(db.queryFails)throw Error('query denied');const json=sql.includes('device_state')?db.device:sql.includes('round_shadow')?db.shadow:sql.includes('landing_v1')?(db.landing.get(key??'')??null):db.legacy;return json===null?null:{json};},runSync:(sql:string,...values:string[])=>{
  db.writes++;if(sql.includes('device_state'))db.device=values[0]!;else if(sql.includes('round_shadow'))db.shadow=values[0]!;else if(sql.includes('landing_v1'))db.landing.set(values[0]!,values[1]!);else db.legacy=sql.startsWith('DELETE')?null:values[0]!;
 }};
}}));
import {deviceReadFailed,hydrateDevice,readDevice,resetDeviceForTests,retryDeviceSave,updateDevice} from '../src/device-store.native';
import {readRound,roundReadFailed,writeRound} from '../src/round-save-io.native';
import {emptySnapshot} from '../src/device/snapshot';
import {parseRoundSave} from '../src/round-save';
const record=()=>parseRoundSave(JSON.stringify({version:1,holes:[8,...Array(17).fill(null)],currentHole:2,unit:'yd'}))!;
beforeEach(async()=>{Object.assign(db,{device:null,legacy:null,shadow:null,landing:new Map(),openFails:false,queryFails:false,writes:0,opens:0});resetDeviceForTests();await readRound();});
describe('native read protection with a mocked SQLite boundary',()=>{
 it('reopens after initial database failure without replacing the saved data',async()=>{
  db.device=JSON.stringify({...emptySnapshot(),settings:{...emptySnapshot().settings,displayName:'Kept'}});const original=db.device;db.openFails=true;
  await hydrateDevice();expect(deviceReadFailed()).toBe(true);expect(retryDeviceSave()).toBe(false);expect(db.device).toBe(original);
  db.openFails=false;await hydrateDevice();expect(deviceReadFailed()).toBe(false);expect(readDevice().settings.displayName).toBe('Kept');expect(db.writes).toBe(1);expect(db.device).not.toContain('Kept');
 });
 it('blocks legacy writes after failed queries until a successful explicit read',async()=>{
  db.legacy=JSON.stringify(record());const original=db.legacy;db.queryFails=true;
  expect(await readRound()).toBeNull();expect(roundReadFailed()).toBe(true);db.queryFails=false;expect(await writeRound(record())).toBe(false);expect(db.legacy).toBe(original);expect(db.writes).toBe(0);
  expect((await readRound())!.holes[0]).toBe(8);expect(roundReadFailed()).toBe(false);expect(await writeRound(record())).toBe(true);
 });
 it('preserves malformed device and legacy rows during explicit writes',async()=>{
  db.device='{broken';db.legacy='';await hydrateDevice();await readRound();updateDevice(s=>({...s,rounds:[]}));expect(retryDeviceSave()).toBe(false);expect(await writeRound(record())).toBe(false);
  expect(db.device).toBe('{broken');expect(db.legacy).toBe('');expect(db.writes).toBe(0);
 });
 it('validates rows again before writes after a successful startup',async()=>{
  await hydrateDevice();await readRound();db.device='{broken';db.legacy='{broken';updateDevice(s=>({...s,rounds:[]}));expect(retryDeviceSave()).toBe(false);expect(await writeRound(record())).toBe(false);expect(db.writes).toBe(0);
 });
});
