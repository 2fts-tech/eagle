import type {LaunchAction, LaunchState} from '../types/state';

export type {LaunchState, LaunchAction} from '../types/state';

export const launchReducer = (state: LaunchState, action: LaunchAction): LaunchState => {
    switch (action.type) {
        case 'RECORD_LAUNCH': {
            const {drum, launch} = action.payload;
            // A reload can list a launch before the reply to the launch itself arrives.
            if (state[drum].some(listed => listed.id === launch.id)) return state;
            return {...state, [drum]: [...state[drum], launch]};
        }
        case 'UNDO_LAUNCH': {
            const {drum, launchId} = action.payload;
            return {...state, [drum]: state[drum].filter(launch => launch.id !== launchId)};
        }
        case 'REPLACE_LAUNCHES':
            return action.payload;
    }
};
