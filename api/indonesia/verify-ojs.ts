import { verifyOjsEndpoint } from '../../server/ojs.ts';

export async function POST(request: Request): Promise<Response> {
  try {
    let body: Record<string, unknown> = {};
    try {
      const parsed: unknown = await request.json();
      if (parsed && typeof parsed === 'object') {
        body = parsed as Record<string, unknown>;
      }
    } catch {
      return Response.json({ error: 'Invalid JSON request body.' }, { status: 400 });
    }

    const rawUrl = typeof body.url === 'string' ? body.url.trim().slice(0, 500) : '';
    if (!rawUrl) {
      return Response.json(
        { error: 'Provide an OJS journal, article, or OAI-PMH URL.' },
        { status: 400 },
      );
    }

    const result = await verifyOjsEndpoint(rawUrl);
    if (result.error && !result.reachable && result.checks.length === 0) {
      return Response.json({ error: result.error, result }, { status: 400 });
    }
    return Response.json({ result });
  } catch (err) {
    return Response.json(
      {
        error: err instanceof Error ? err.message : 'OJS / OAI-PMH verification failed',
      },
      { status: 500 },
    );
  }
}
