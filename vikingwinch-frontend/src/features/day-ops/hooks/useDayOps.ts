import { createContext, useContext } from 'react';
import type { Inspection, Remark, Repair, Today } from '../../../core/types';

export interface DayOpsContextType {
    /** Null until the first load succeeds. A failed reload keeps the last one. */
    today: Today | null;
    loadError: string | null;
    /** Never throws. A failure is in `loadError`. */
    reload: () => Promise<void>;
    /** True while a step is being sent. Another one is ignored until then. */
    isSaving: boolean;
    /** Why the last step, launch, undo, remark or repair was not saved, or a repair not deleted. */
    actionError: string | null;
    clearActionError: () => void;
    /** Sends a launch or an undo. Never throws. A failure is in `actionError`, and a refusal loads the day again. */
    saveLaunch: (request: () => Promise<void>) => Promise<void>;
    /** Sends a remark and adds it to the day on the screen. Never throws. Resolves to why it was not saved, or null. */
    saveRemark: (request: () => Promise<Remark>) => Promise<string | null>;
    /** The same for a repair. */
    saveRepair: (request: () => Promise<Repair>) => Promise<string | null>;
    /** Sends the request that deletes this repair and takes it off the day on the screen. Resolves like `saveRemark`. */
    removeRepair: (repairId: string, request: () => Promise<void>) => Promise<string | null>;
    /** The steps never throw. They resolve to whether they were saved, and a failure is in `actionError`. */
    signInspection: (inspection: Inspection) => Promise<boolean>;
    recordSignOn: (traineeSn: string | null) => Promise<boolean>;
    changeTrainee: (traineeSn: string | null) => Promise<boolean>;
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
