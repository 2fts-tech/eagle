import {apiFetch} from '../../../core/http/fetchClient';

export const postRemark = (winchId: number, launchId: string, text: string): Promise<void> =>
    apiFetch<void>(`/winches/${winchId}/launches/${launchId}/remarks`, {method: 'POST', body: JSON.stringify({text})});
