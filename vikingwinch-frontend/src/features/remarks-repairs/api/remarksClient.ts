import {apiFetch} from '../../../core/http/fetchClient';
import type {NewRemark, Remark} from '../../../core/types';

export const postRemark = (winchId: number, remark: NewRemark): Promise<Remark> =>
    apiFetch<Remark>(`/winches/${winchId}/remarks`, {method: 'POST', body: JSON.stringify(remark)});
