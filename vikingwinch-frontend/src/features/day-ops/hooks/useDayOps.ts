import { createContext, useContext } from 'react';
import type { Inspection, Today } from '../../../core/types';

export interface DayOpsContextType {
    /** Null until the first load succeeds. A failed reload keeps the last one. */
    today: Today | null;
    loadError: string | null;
    /** Never throws. A failure is in `loadError`. */
    reload: () => Promise<void>;
    /** True while a step is being sent. Another one is ignored until then. */
    isSaving: boolean;
    /** Why the last step, launch or undo was not saved. */
    actionError: string | null;
    clearActionError: () => void;
    /** Shows why something was not saved, and loads the day again if the server refused it. Never throws. */
    handleFailure: (error: unknown) => Promise<void>;
    /** The steps never throw. They resolve to whether they were saved, and a failure is in `actionError`. */
    signInspection: (inspection: Inspection) => Promise<boolean>;
    recordSignOn: (traineeSn: string | null) => Promise<boolean>;
    recordCableCheck: () => Promise<boolean>;
    finishDay: (hours: number) => Promise<boolean>;
}

export const DayOpsContext = createContext<DayOpsContextType | null>(null);

export const useDayOps = (): DayOpsContextType => {
    const context = useContext(DayOpsContext);
    if (!context) {
        throw new Error('useDayOps must be used within DayOpsProvider');
    }
    return context;
};
