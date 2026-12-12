import client from './client';
import type { LatestReleaseResponse } from '@bogolive/shared';

export const appUpdateApi = {
  getLatest: () =>
    client.get<{ success: boolean; data: LatestReleaseResponse }>('/app/latest', {
      params: { t: Date.now() },
    }),
};
