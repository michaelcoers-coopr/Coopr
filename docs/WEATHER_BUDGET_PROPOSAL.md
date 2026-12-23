# S03 · Proposal awaiting Mike's separate decision

The hosted GET handler has no active limit. A tested injection point after cache lookup and before signing can reject a provider call. No adapter is installed. Upstash, the existing caddie and extraction budgets and phone-to-NWS traffic are untouched.

Propose an initial budget of 6 uncached lookups per minute per authenticated installation, with an additional shared 60 per minute per trusted network address as a backstop. These are proposed test thresholds only. Validate on a shared clubhouse network, decide cost ceiling, trusted proxy and installation identity, shared atomic storage and rollback before enabling anything. One lookup can trigger two upstream calls. Require cache hits to remain free, 429 with Retry-After when exhausted, and offline play on limiter failure. Do not enable without separate approval.
