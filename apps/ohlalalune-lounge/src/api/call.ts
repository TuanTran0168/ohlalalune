/** The Director answered, but said no. `code` is stable; the message is not shown. */
export class RefusedError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(`${status} ${code}`);
    this.name = "RefusedError";
  }
}

const TIMEOUT_MILLISECONDS = 8_000;

/** One request to the Director, with a time limit. */
export async function call<Answer>(method: string, path: string, body?: unknown): Promise<Answer> {
  const response = await fetch(`/api/v1${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MILLISECONDS),
    cache: "no-store",
  });
  if (!response.ok) {
    const problem = (await response.json().catch(() => null)) as { code?: string } | null;
    throw new RefusedError(response.status, problem?.code ?? "unknown");
  }
  // "Accepted" and "done" may come without a body.
  const answer = await response.text();
  return (answer ? JSON.parse(answer) : undefined) as Answer;
}
