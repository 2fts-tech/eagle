import type {WinchExport} from '../types';
import {apiFetch} from '../../../core/http/fetchClient';

export const getExport = async (winchId: number, day: string): Promise<WinchExport> => {
    return apiFetch<WinchExport>(`/winches/${winchId}/export?day=${day}`);
};
