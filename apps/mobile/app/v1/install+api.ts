import { serveInstall } from '../../src/install-host';

export function OPTIONS(request: Request) {
  return serveInstall(request);
}

export function POST(request: Request) {
  return serveInstall(request);
}
