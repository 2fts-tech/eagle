import { createContext, useContext } from 'react';
import type { DrumLaunches, DrumPosition } from '../../../core/types';
import type { DerivedWinchState } from '../types';

export interface LaunchOpsContextType {
    /** Changes with each launch and undo, before the day is loaded again. */
    launches: DrumLaunches;
    derived: DerivedWinchState;
    /** Drums with a launch or an undo being sent; their controls should be disabled. */
    pendingDrums: Record<DrumPosition, boolean>;
    /** Neither throws. A failure goes to the provider's `onFailure`. */
    executeLaunch: (drum: DrumPosition, burn?: boolean) => Promise<void>;
    undoLaunch: (drum: DrumPosition) => Promise<void>;
}

export const LaunchOpsContext = createContext<LaunchOpsContextType | null>(null);

export const useLaunchOps = (): LaunchOpsContextType => {
    const context = useContext(LaunchOpsContext);
    if (!context) {
        throw new Error('useLaunchOps must be used within LaunchOpsProvider');
    }
    return context;
};
