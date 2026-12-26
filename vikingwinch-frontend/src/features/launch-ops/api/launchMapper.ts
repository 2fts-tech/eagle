import type {Launch} from '../../../core/types';
import type {LaunchResponse} from '../types/api';

export const toLaunch = (dto: LaunchResponse): Launch => ({
    id: String(dto.launch_id),
    number: dto.launch_number,
    is_burn: dto.launch_number === null,
    launched_at: dto.timestamp,
    driver_sn: dto.operator_sn,
    remarks: [],
    repairs: [],
});
