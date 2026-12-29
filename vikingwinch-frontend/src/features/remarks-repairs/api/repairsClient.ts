import {ApiError, apiFetch} from '../../../core/http/fetchClient';
import type {NewRepair, Repair} from '../../../core/types';

export const postRepair = (winchId: number, repair: NewRepair): Promise<Repair> =>
    apiFetch<Repair>(`/winches/${winchId}/repairs`, {method: 'POST', body: JSON.stringify(repair)});

export const deleteRepair = async (winchId: number, repairId: string): Promise<void> => {
    try {
        await apiFetch<void>(`/winches/${winchId}/repairs/${repairId}`, {method: 'DELETE'});
    } catch (err) {
        // Already gone, as when the reply to an earlier try was lost.
        if (!(err instanceof ApiError && err.status === 404)) throw err;
    }
};
