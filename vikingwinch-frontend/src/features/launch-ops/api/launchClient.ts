import type { Launch } from '../../../core/types';
import type { LaunchPayload } from '../types/index.ts';
import { apiFetch } from '../../../core/http/fetchClient';

export const postLaunchToDb = async (winchId: number, payload: LaunchPayload): Promise<Launch> => {
    return apiFetch<Launch>(`/winches/${winchId}/launches`, {
        method: 'POST',
        body: JSON.stringify(payload),
    });
};

export const removeLaunchFromDb = async (winchId: number, launchId: string): Promise<void> => {
    return apiFetch<void>(`/winches/${winchId}/launches/${launchId}`, {
        method: 'DELETE',
    });
};
