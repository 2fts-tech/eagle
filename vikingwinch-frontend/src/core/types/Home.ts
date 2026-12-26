import type {OperatorRead} from './OperatorRead';

export type WinchStatus = 'default' | 'di_complete' | 'in_use' | 'day_finished';

export interface HomeWinch {
    id: number;
    registration: string;
    status: WinchStatus;
}

export interface Home {
    operator: OperatorRead;
    winches: HomeWinch[];
}
