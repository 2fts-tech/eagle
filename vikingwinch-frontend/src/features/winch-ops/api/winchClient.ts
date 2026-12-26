import type {WinchExport} from '../types';
import {apiFetch} from '../../../core/http/fetchClient';

export const getExport = async (winchId: number, day: string): Promise<WinchExport> => {
    return apiFetch<WinchExport>(`/winches/${winchId}/export?day=${day}`);
};

export const getBroughtForward = async (winchId: number, day: string): Promise<{left: number | null, right: number | null, hours: number | null}> => {
    return apiFetch<{left: number | null, right: number | null, hours: number | null}>(`/winch/${winchId}/bf_info?day=${day}`);
};
