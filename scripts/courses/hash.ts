import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { COMBINED_HASH_ENCODING, COMBINED_HASH_INPUTS, combinedBuildHash } from '../../packages/course/src/package/hash';

const root = process.cwd();
const hash = combinedBuildHash(COMBINED_HASH_INPUTS.map((path) => ({ path, body: readFileSync(join(root, path)) })));
console.log(hash);
console.log(COMBINED_HASH_ENCODING);
for (const path of COMBINED_HASH_INPUTS) console.log(path);
