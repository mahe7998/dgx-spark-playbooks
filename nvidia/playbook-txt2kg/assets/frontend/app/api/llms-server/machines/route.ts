//
// GET /api/llms-server/machines[?refresh=1]
// Lists the llms_server machines on the tailnet and their chat models.
//
import { NextRequest, NextResponse } from 'next/server';
import { getLlmsServerMachines, localBaseUrl } from '@/lib/llms-server';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  if (!localBaseUrl()) {
    return NextResponse.json({ enabled: false, machines: [] });
  }
  const refresh = req.nextUrl.searchParams.get('refresh') === '1';
  const machines = await getLlmsServerMachines(refresh);
  return NextResponse.json({
    enabled: true,
    defaultModel: process.env.VLLM_MODEL,
    defaultBaseUrl: localBaseUrl(),
    machines,
  });
}
