import type {Person} from './Person';

export type Stage = 'inspection' | 'sign_on' | 'launch' | 'finished';

export interface Repair {
    text: string;
    worker_sn: string;
    supervisor_sn: string;
}

export interface Launch {
    id: string;
    /** Burns have none. */
    number: number | null;
    is_burn: boolean;
    launched_at: string;
    driver_sn: string;
    repairs: Repair[];
}

export interface Remark {
    id: string;
    text: string;
    /** Null if it is not about one launch. */
    launch_id: string | null;
    added_at: string;
}

/** The app makes the ID, so that the server knows a remark that is sent again. */
export type NewRemark = Omit<Remark, 'added_at'>;

export interface DrumLaunches {
    left: Launch[];
    right: Launch[];
}

export interface BroughtForward {
    left: number | null;
    right: number | null;
    hours: number | null;
}

/** The readings entered when the inspection is signed. */
export interface Inspection {
    left: number;
    right: number;
    hours: number;
}

export interface SignedOn {
    operator: Person;
    /** Never with a name, which the app must not show. */
    trainee_sn: string | null;
}

/** Everything a winch tab shows, and which screen to show it on. */
export interface Today {
    winch: { id: number; registration: string };
    /** The server's day, in UTC. Not always the same as the phone's. */
    day: string;
    stage: Stage;
    brought_forward: BroughtForward;
    inspection_hours: number | null;
    finish_hours: number | null;
    cable_check_signed: boolean;
    signed_on: SignedOn | null;
    launches: DrumLaunches;
    /** In the order they were added. */
    remarks: Remark[];
}
