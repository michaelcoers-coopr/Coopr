/**
 * Opt-in live model eval. CI must not run this file.
 * Set CADDIE_LIVE_EVAL=1 and CADDIE_LLM_API_KEY in the shell. Never commit the key.
 */
import { serveCaddie } from '../apps/mobile/src/caddie-host';
import { issueInstallToken } from '../apps/mobile/src/install-auth';

if (process.env.CADDIE_LIVE_EVAL !== '1') {
  console.error('Refusing to call a live model. Set CADDIE_LIVE_EVAL=1 to opt in.');
  process.exit(1);
}
if (!process.env.CADDIE_LLM_API_KEY || !process.env.COOPR_INSTALL_SECRET) {
  console.error('CADDIE_LLM_API_KEY and COOPR_INSTALL_SECRET must be set in the shell.');
  process.exit(1);
}

const now = Date.now();
const token = issueInstallToken(process.env.COOPR_INSTALL_SECRET, 'c'.repeat(32), now);
const response = await serveCaddie(new Request('https://local/v1/caddie', {
  method: 'POST',
  headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
  body: JSON.stringify({
    transcript: 'What should I hit?',
    context: {
      hole: 4, par: 4, gpsYards: 154, profiles: [{
        clubId: '7-iron', clubLabel: '7 iron', metric: 'carry', stockYards: 150, blended: false,
        dispersionKnown: false, p20: 142, p80: 156, sampleSize: 8,
      }],
    },
  }),
}));
const text = await response.text();
if (text.includes(process.env.CADDIE_LLM_API_KEY)) {
  console.error('The live reply leaked the model key.');
  process.exit(1);
}
console.log(text.includes('"mode":"live"') || text.includes('"mode":"sample"') ? 'live eval finished' : 'live eval returned an unexpected body');
