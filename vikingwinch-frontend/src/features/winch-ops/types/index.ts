import type {Person} from '../../../core/types';

export type TabView = 'loading' | 'inspection' | 'sign_on' | 'launch' | 'skylog';

export interface ExportRepair {
    text: string;
    worker: Person;
    supervisor: Person;
}

export interface ExportLaunch {
    number: number | null;
    is_burn: boolean;
    driver: Person;
    remarks: string[];
    repairs: ExportRepair[];
}

/** Everything the winch log spreadsheet shows for one winch and day. */
export interface WinchExport {
    squadron_id: string;
    winch: { id: number; registration: string };
    day: string;
    brought_forward: { left: number | null; right: number | null };
    inspection_hours: number | null;
    finish_hours: number | null;
    inspected_by: Person | null;
    cable_checked_by: Person | null;
    sign_ons: { operator: Person; trainee: Person | null; signed_on_at: string }[];
    launches: { left: ExportLaunch[]; right: ExportLaunch[] };
}
