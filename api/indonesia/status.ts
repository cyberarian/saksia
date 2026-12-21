import { getIndonesiaEcosystemStatus } from '../../server/indonesia.ts';

export async function GET(): Promise<Response> {
  return Response.json(getIndonesiaEcosystemStatus());
}
