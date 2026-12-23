import { withBrowserAccess } from '../../src/browser-access';
import { serveWeather } from '../../src/weatherkit';

export function GET(request: Request) {
  return withBrowserAccess(request, 'GET', () => serveWeather(request));
}

export const OPTIONS = GET;
