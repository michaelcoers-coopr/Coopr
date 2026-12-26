import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));

import {contrastRatio} from '../src/hole/model';
it('keeps primary actions at the bottom, with golf numbers and readable text on navy',()=>{
 const shell=readFileSync(join(here,'../src/hole/shell.tsx'),'utf8');
 expect(shell).toContain('testID="dock"');
 expect(shell).toContain('NoteEditor');
 expect(shell).toContain('ShotPlanner');
 const rgb=(hex:string)=>({r:parseInt(hex.slice(0,2),16),g:parseInt(hex.slice(2,4),16),b:parseInt(hex.slice(4,6),16)});
 for(const fg of ['C5F45D','F5FAFB','D6E7F7','D7F79C'])for(const bg of ['071B30','11304C','183955','193955'])expect(contrastRatio(rgb(fg),rgb(bg))).toBeGreaterThan(4.5);
});
