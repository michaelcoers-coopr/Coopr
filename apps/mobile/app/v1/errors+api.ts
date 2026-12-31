import { serveErrors } from '../../src/error-host';

export function OPTIONS(request: Request) {
  return serveErrors(request);
}

export function POST(request: Request) {
  return serveErrors(request);
}
