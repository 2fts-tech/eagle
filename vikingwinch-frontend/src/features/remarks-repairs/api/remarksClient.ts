import type {RepairPayload} from '../types';
import {apiFetch} from '../../../core/http/fetchClient';

const post = (winchId: number, launchId: string, kind: 'remarks' | 'repairs', body: object): Promise<void> =>
    apiFetch<void>(`/winches/${winchId}/launches/${launchId}/${kind}`, {method: 'POST', body: JSON.stringify(body)});

export const postRemark = (winchId: number, launchId: string, text: string): Promise<void> =>
    post(winchId, launchId, 'remarks', {text});

export const postRepair = (winchId: number, launchId: string, repair: RepairPayload): Promise<void> =>
    post(winchId, launchId, 'repairs', repair);
