import type { APIRoute } from 'astro';
import { getRuntime } from '@/server/runtime';

export const GET: APIRoute = async () => {
  const { metricsStore } = getRuntime();
  const points = await metricsStore.read();
  return new Response(JSON.stringify({ retentionDays: 7, points }), {
    status: 200,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-cache',
    },
  });
};
