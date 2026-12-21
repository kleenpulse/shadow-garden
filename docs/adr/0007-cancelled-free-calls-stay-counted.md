# 0007. A cancelled free-tier call stays counted

- **Status:** Accepted
- **Date:** 2026-12-21
- **Applies to:** `app/api/agent/llm/chat/completions/route.ts`, `scripts/agent/free-tier-route.test.ts`

## Context

The assistant's free tier counts a model call before it runs, and takes the call back off the count when the model never answers. That rule was written when every model on the free tier cost nothing. SubQ bills its calls, and the daily caps in `lib/agent/free-tier.ts` are what limits the bill.

The visitor's abort signal is passed to the provider request. When a visitor cancels before the provider has answered, the request throws, the same as a network failure does. Refunding both meant that a caller could send a full prompt, cancel, and repeat without ever reaching a cap. Whether SubQ bills a call cancelled that early is not known.

## Decision

- When the provider request throws and `request.signal` is aborted, the call and its question stay counted.
- When it throws for any other reason, or the provider answers with an error, the call is refunded as before.

## Consequences

- A visitor who cancels a question in its first moment loses that question for the day.
- This relies on the host passing a disconnect to `request.signal`. A host that does not pass it lets the provider call finish, and a finished call is counted anyway.
- The caps limit the number of calls, not their size. A call may still carry up to `maxBodyChars` characters.
