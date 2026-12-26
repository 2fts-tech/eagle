import { createContext, useContext } from 'react';
import type { Today } from '../../../core/types';

export interface DayOpsContextType {
    /** Null until the first load succeeds. A failed reload keeps the last one. */
    today: Today | null;
    loadError: string | null;
    /** Never throws. A failure is in `loadError`. */
    reload: () => Promise<void>;
    finishDay: (hours: number) => Promise<void>;
    recordSignOn: (traineeSn: string | null) => Promise<void>;
    /** Does not reload, because the drum corrections are sent after it. */
    recordDI: (hours: number) => Promise<void>;
    recordCableCheck: () => Promise<void>;
}

export const DayOpsContext = createContext<DayOpsContextType | null>(null);

export const useDayOps = (): DayOpsContextType => {
    const context = useContext(DayOpsContext);
    if (!context) {
        throw new Error('useDayOps must be used within DayOpsProvider');
    }
    return context;
};
