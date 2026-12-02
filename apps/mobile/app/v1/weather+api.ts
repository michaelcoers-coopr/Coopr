import { serveWeather } from '../../src/weatherkit';

export function GET(request: Request) {
  return serveWeather(request);
}
