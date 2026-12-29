import {apiFetch} from '../../../core/http/fetchClient';
import type {NewRepair, Repair} from '../../../core/types';

export const postRepair = (winchId: number, repair: NewRepair): Promise<Repair> =>
    apiFetch<Repair>(`/winches/${winchId}/repairs`, {method: 'POST', body: JSON.stringify(repair)});
