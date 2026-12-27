import type {Inspection, Today} from '../../../core/types';
import {apiFetch} from '../../../core/http/fetchClient';

export const getToday = async (winchId: number): Promise<Today> => apiFetch<Today>(`/winches/${winchId}/today`);

const post = async (winchId: number, step: string, body?: object): Promise<Today> =>
    apiFetch<Today>(`/winches/${winchId}/${step}`, {method: 'POST', body: body && JSON.stringify(body)});

export const postInspection = (winchId: number, inspection: Inspection) => post(winchId, 'inspection', inspection);

export const postSignOn = (winchId: number, traineeSn: string | null) => post(winchId, 'sign-on', {trainee_sn: traineeSn});

export const postCableCheck = (winchId: number) => post(winchId, 'cable-check');

export const postFinish = (winchId: number, hours: number) => post(winchId, 'finish', {hours});
