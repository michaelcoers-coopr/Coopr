/** No production policy or budget is installed here. A shared adapter must
 * reserve an upstream lookup atomically after separate founder approval. */
export interface WeatherBudget {
  reserve(request: Request, now: number): Promise<{ allowed: true } | { allowed: false; retrySeconds: number }>;
}

export async function checkWeatherBudget(budget: WeatherBudget, request: Request, now: number): Promise<Response | null> {
  const headers = { 'cache-control': 'no-store', 'content-type': 'application/json' };
  try {
    const decision = await budget.reserve(request, now);
    if (decision.allowed) return null;
    if (!Number.isSafeInteger(decision.retrySeconds) || decision.retrySeconds < 1) throw new Error();
    return new Response(JSON.stringify({ available: false, reason: 'Weather request limit reached.' }), {
      status: 429, headers: { ...headers, 'retry-after': String(decision.retrySeconds) },
    });
  } catch {
    return new Response(JSON.stringify({ available: false, reason: 'Weather is unavailable.' }), { status: 503, headers });
  }
}
