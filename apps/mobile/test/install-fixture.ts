import { issueInstallToken } from '../src/install-auth';

export const INSTALL_SECRET = 'test-install-secret-value';
export const INSTALL_ID = 'a'.repeat(32);

export function installEnv(extra: Record<string, string | undefined> = {}) {
  return { COOPR_INSTALL_SECRET: INSTALL_SECRET, ...extra };
}

export function installHeaders(now = Date.now(), installId = INSTALL_ID) {
  return { authorization: `Bearer ${issueInstallToken(INSTALL_SECRET, installId, now)}` };
}
