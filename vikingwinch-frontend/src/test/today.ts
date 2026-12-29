import type {Launch, Person, Remark, Repair, Today} from '../core/types';

export const JONES: Person = {service_no: 'OP1', name: 'Geronimo Jones'};
export const BLOGGS: Person = {service_no: 'OP2', name: 'Charlie Bloggs'};

export const makeLaunch = (id: string, overrides: Partial<Launch> = {}): Launch => ({
    id,
    number: Number(id),
    is_burn: false,
    launched_at: '2026-09-16T10:00:00Z',
    driver_sn: JONES.service_no,
    ...overrides,
});

export const makeRemark = (id: string, overrides: Partial<Remark> = {}): Remark => ({
    id,
    text: 'PLF',
    launch_id: null,
    added_at: '2026-09-16T10:05:00Z',
    ...overrides,
});

/** Added by Jones, who signed as the worker. */
export const makeRepair = (id: string, overrides: Partial<Repair> = {}): Repair => ({
    id,
    text: 'New rope',
    launch_id: null,
    added_at: '2026-09-16T10:10:00Z',
    worker: JONES,
    supervisor: null,
    can_delete: true,
    ...overrides,
});

/** Winch 1 on a day that Jones has inspected, signed on to and cable checked. */
export const makeToday = (overrides: Partial<Today> = {}): Today => ({
    winch: {id: 1, registration: 'W1'},
    day: '2026-09-16',
    stage: 'launch',
    brought_forward: {left: 15, right: 8, hours: 49.5},
    inspection_hours: 50,
    finish_hours: null,
    cable_check_signed: true,
    signed_on: {operator: JONES, trainee_sn: null},
    launches: {left: [], right: []},
    remarks: [],
    repairs: [],
    ...overrides,
});
