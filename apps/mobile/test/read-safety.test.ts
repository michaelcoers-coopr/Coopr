import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LocalStoreProvider, useLocalStore } from '../src/local-store';
import { DEVICE_KEY, deviceReadFailed, hydrateDevice, readDevice, resetDeviceForTests, resetDeviceFromStorage, retryDeviceSave, updateDevice } from '../src/device-store';
import { emptySnapshot } from '../src/device/snapshot';
import { parseRoundSave, ROUND_KEY } from '../src/round-save';
import { readRoundSync, roundReadFailed, writeRound } from '../src/round-save-io';
import { commitHole, emptyMarks } from '../src/games/present';
import { writeOpenFoursome } from '../src/games/store';
import type { FoursomeSave } from '@coopr/games';
import { acceptShotYards } from '@coopr/engine';
import { scoreCommit } from '../src/design/play-polish';
import { saveHighCedarsOpen } from '../src/cedars-round';

const round = () => parseRoundSave(JSON.stringify({version:1,holes:[7,...Array(17).fill(null)],currentHole:3,unit:'yd'}))!;
const snapshot = () => ({...emptySnapshot(),settings:{...emptySnapshot().settings,displayName:'Saved player'},highCedarsOpen:{hole:3,tee:'white',strokes:[7,...Array(17).fill(null)],id:'saved-open'}});
let values: Map<string,string>, readsFail: string | null, writesFail: boolean, writes: number;
let renderer: ReactTestRenderer | undefined, store: ReturnType<typeof useLocalStore> | undefined;
let retry: (()=>void) | undefined;
function Capture(){store=useLocalStore();return null;}
async function mount(){await act(async()=>{renderer=create(createElement(LocalStoreProvider,{loadError:(again)=>{retry=again;return null;}},createElement(Capture)));});}
beforeEach(()=>{
 (globalThis as {IS_REACT_ACT_ENVIRONMENT?:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
 values=new Map();readsFail=null;writesFail=false;writes=0;retry=undefined;store=undefined;
 vi.stubGlobal('localStorage',{getItem:(key:string)=>{if(key===readsFail)throw Error('read denied');return values.get(key)??null;},setItem:(key:string,value:string)=>{if(writesFail)throw Error('write denied');writes++;values.set(key,value);}});
 resetDeviceForTests();readRoundSync();
});
afterEach(async()=>{if(renderer)await act(async()=>renderer!.unmount());renderer=undefined;resetDeviceForTests();vi.unstubAllGlobals();});

describe('saved data startup protection',()=>{
 it('round-trips actual Games defaults and explicit empty stakes without quarantining them',()=>{
  const game:FoursomeSave={id:'game',courseName:'High Cedars',players:[{id:'a',name:'A',courseHandicap:0,isDeviceOwner:true},{id:'b',name:'B',courseHandicap:0,isDeviceOwner:false}],games:[{kind:'nassau',stake:null,front:null,back:null,total:null,press:null}],holes:[{number:1,par:4,strokeIndex:1,scores:[]}],grossOnly:true,wholeUnits:true,finishedOn:null};
  const entered=commitHole(game,1,[{playerId:'a',gross:4,pickup:false},{playerId:'b',gross:5,pickup:false}],emptyMarks());
  hydrateDevice();writeOpenFoursome(entered);expect(retryDeviceSave()).toBe(true);resetDeviceForTests();hydrateDevice();expect(deviceReadFailed()).toBe(false);expect(readDevice().foursome).toEqual(entered);
 });
 it('preserves high scores and distances accepted by the existing input controls',async()=>{
  const score=scoreCommit(15,'up',1);const yards=acceptShotYards(1001) as number;
  hydrateDevice();saveHighCedarsOpen({id:'high-score',revision:1,hole:1,tee:'white',strokes:[score,...Array(17).fill(null)]});expect(retryDeviceSave()).toBe(true);resetDeviceForTests();hydrateDevice();expect(deviceReadFailed()).toBe(false);expect(readDevice().highCedarsOpen!.strokes[0]).toBe(score);
  const saved={...round(),manualYards:{'1':yards}};expect(await writeRound(saved)).toBe(true);expect(readRoundSync()).toEqual(saved);expect(await writeRound({...saved,manualYards:{'1':100}})).toBe(true);
 });
 it('refuses unsupported outgoing edits without poisoning the previous readable record',async()=>{
  hydrateDevice();expect(retryDeviceSave()).toBe(true);expect(await writeRound(round())).toBe(true);const before=[...values];
  updateDevice(s=>({...s,highCedarsOpen:{hole:1,tee:'white',strokes:[NaN,...Array(17).fill(null)]}}));expect(retryDeviceSave()).toBe(false);
  expect(await writeRound({...round(),manualYards:{'1':NaN}})).toBe(false);expect([...values]).toEqual(before);expect(readRoundSync()!.holes[0]).toBe(7);
 });
 it('opens a genuinely missing installation and permits its initial save',async()=>{await mount();expect(store).toBeDefined();expect(retry).toBeUndefined();expect(roundReadFailed()).toBe(false);expect(writes).toBeGreaterThan(0);});
 it.each([DEVICE_KEY,ROUND_KEY])('retries a transient %s read without replacing either saved copy',async(key)=>{
  values.set(DEVICE_KEY,JSON.stringify(snapshot()));values.set(ROUND_KEY,JSON.stringify(round()));const original=[...values];readsFail=key;
  await mount();expect(store).toBeUndefined();expect(retry).toBeTypeOf('function');expect([...values]).toEqual(original);expect(writes).toBe(0);
  await act(async()=>{expect(retryDeviceSave()).toBe(key!==DEVICE_KEY);}); // Only the affected backing record is quarantined.
  expect(values.get(key)).toBe(original.find(([k])=>k===key)![1]);
  readsFail=null;await act(async()=>retry!());expect(store).toBeDefined();expect(store!.holes[0]).toBe(7);expect(readDevice().settings.displayName).toBe('Saved player');
 });
 it.each(['','{','null','[]',JSON.stringify({...snapshot(),version:2}),JSON.stringify({...snapshot(),highCedarsOpen:{...snapshot().highCedarsOpen,strokes:[7]}}),JSON.stringify({...snapshot(),bag:[{id:42}]})])('quarantines invalid device bytes %# across retry, edits and commit attempts',async(raw)=>{
  values.set(DEVICE_KEY,raw);await mount();expect(store).toBeUndefined();expect(deviceReadFailed()).toBe(true);
  await act(async()=>{updateDevice(s=>({...s,settings:{...s.settings,displayName:'Temporary'}}));expect(retryDeviceSave()).toBe(false);});
  expect(values.get(DEVICE_KEY)).toBe(raw);expect(writes).toBe(0);expect(readDevice().settings.displayName).toBe('Temporary');
  await act(async()=>resetDeviceFromStorage());expect(readDevice().settings.displayName).toBe('Temporary');expect(values.get(DEVICE_KEY)).toBe(raw);
 });
 it.each(['','{','null','[]',JSON.stringify({...round(),version:2}),JSON.stringify({...round(),tagged:[{bad:true}]}),JSON.stringify({...round(),sharedRound:{id:'r',revision:0,tee:'white'}})])('preserves invalid legacy bytes %# across startup and explicit writes',async(raw)=>{
  values.set(ROUND_KEY,raw);await mount();expect(store).toBeUndefined();expect(roundReadFailed()).toBe(true);
  expect(await writeRound(round())).toBe(false);await act(async()=>retry!());expect(values.get(ROUND_KEY)).toBe(raw);expect(writes).toBe(0);
 });
 it('does not overwrite newly corrupt backing data even after a healthy read',async()=>{
  hydrateDevice();readRoundSync();values.set(DEVICE_KEY,'broken device');values.set(ROUND_KEY,'broken legacy');
  updateDevice(s=>({...s,settings:{...s.settings,displayName:'Current'}}));expect(retryDeviceSave()).toBe(false);expect(await writeRound(round())).toBe(false);
  expect(values.get(DEVICE_KEY)).toBe('broken device');expect(values.get(ROUND_KEY)).toBe('broken legacy');
 });
 it('keeps unsaved current edits when a caller reloads the runtime',()=>{
  hydrateDevice();writesFail=true;updateDevice(s=>({...s,settings:{...s.settings,displayName:'Unsaved'}}));resetDeviceFromStorage();expect(readDevice().settings.displayName).toBe('Unsaved');
  writesFail=false;expect(retryDeviceSave()).toBe(true);resetDeviceFromStorage();expect(readDevice().settings.displayName).toBe('Unsaved');
 });
 it('reads a valid legacy migration without requiring a write and never removes its source',()=>{
  values.set('coopr.voice','chill');writesFail=true;hydrateDevice();expect(deviceReadFailed()).toBe(false);expect(readDevice().settings.voice).toBe('chill');expect(values.has(DEVICE_KEY)).toBe(false);expect(values.get('coopr.voice')).toBe('chill');
  writesFail=false;expect(retryDeviceSave()).toBe(true);expect(values.get('coopr.voice')).toBe('chill');
 });
 it.each(['','{'])('does not replace a malformed migration record %#',raw=>{
  values.set('coopr.analysis.rounds.v1',raw);hydrateDevice();expect(deviceReadFailed()).toBe(true);expect(retryDeviceSave()).toBe(false);expect(values.has(DEVICE_KEY)).toBe(false);expect(values.get('coopr.analysis.rounds.v1')).toBe(raw);
 });
});
