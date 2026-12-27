import type {DrumLaunches, DrumPosition, Launch} from '../../../core/types';

export type LaunchState = DrumLaunches;

export type LaunchAction =
    | { type: 'RECORD_LAUNCH'; payload: { drum: DrumPosition; launch: Launch } }
    | { type: 'UNDO_LAUNCH'; payload: { drum: DrumPosition; launchId: string } }
    | { type: 'REPLACE_LAUNCHES'; payload: DrumLaunches };

export interface DerivedWinchState {
  leftTotal: number;
  rightTotal: number;
  leftLaunches: number;
  rightLaunches: number;
  leftLast: string | null;
  rightLast: string | null;
  lastDrum: DrumPosition | null;
  leftLastRecord: Launch | undefined;
  rightLastRecord: Launch | undefined;
}
