import { performIndonesianLookup } from '../../server/indonesia.ts';

export async function GET(request: Request): Promise<Response> {
  const { searchParams } = new URL(request.url);
  const q = (searchParams.get('q') || '').trim().slice(0, 140);
  const issn = (searchParams.get('issn') || '').trim().slice(0, 20);
  const doi = (searchParams.get('doi') || '').trim().slice(0, 180);
  const indonesianOnly =
    searchParams.get('idOnly') === 'true' || searchParams.get('idOnly') === '1';
  const rawLimit = Number.parseInt(searchParams.get('limit') || '15', 10);
  const limit = Number.isFinite(rawLimit) ? Math.min(25, Math.max(1, rawLimit)) : 15;

  if (!q && !issn && !doi) {
    return Response.json(
      { error: 'Provide at least one query parameter: q, issn, or doi.' },
      { status: 400 },
    );
  }

  try {
    const result = await performIndonesianLookup({
      query: q,
      issn,
      doi,
      indonesianOnly,
      limit,
    });
    return Response.json(result);
  } catch (err) {
    return Response.json(
      {
        error: err instanceof Error ? err.message : 'Indonesian ecosystem lookup failed',
      },
      { status: 500 },
    );
  }
}
