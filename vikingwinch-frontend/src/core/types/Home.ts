import type {Person} from './Person';

export type WinchStatus = 'default' | 'di_complete' | 'in_use' | 'day_finished';

export interface HomeWinch {
    id: number;
    registration: string;
    status: WinchStatus;
}

export interface Home {
    operator: Person & { squadron_id: string };
    winches: HomeWinch[];
}
