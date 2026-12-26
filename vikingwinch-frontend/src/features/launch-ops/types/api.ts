import type {DrumPosition} from '../../../core/types';

export interface LaunchPayload {
    drum: DrumPosition;
    is_burn: boolean;
    driver_sn: string;
}
