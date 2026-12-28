import {apiFetch} from './fetchClient';

/** The initials of someone in the operator's squadron. Any other number is refused. */
export const getInitials = async (serviceNo: string): Promise<string> =>
    (await apiFetch<{ initials: string }>(`/people/${encodeURIComponent(serviceNo)}`)).initials;
