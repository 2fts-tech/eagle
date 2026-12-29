import {apiFetch} from '../../../core/http/fetchClient';
import type {Remark} from '../../../core/types';

export const postRemark = (winchId: number, launchId: string | null, text: string): Promise<Remark> =>
    apiFetch<Remark>(`/winches/${winchId}/remarks`, {method: 'POST', body: JSON.stringify({text, launch_id: launchId})});
