import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Today } from '../../../core/types';
import type { DayLogPayload } from '../types';
import { getToday, postDayLogToDb } from '../api/dayOpsClient';
import { useSessionIdentity } from '../../../app/hooks/useSessionIdentity';
import { DayOpsContext } from '../hooks/useDayOps';

export const DayOpsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const { winchId, squadronId, operatorSn } = useSessionIdentity();
    const [today, setToday] = useState<Today | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const latestLoad = useRef(0);

    const reload = useCallback(async () => {
        const load = ++latestLoad.current;
        setLoadError(null);
        try {
            const loaded = await getToday(winchId);
            if (load === latestLoad.current) setToday(loaded);
        } catch (err) {
            console.error('Failed to load the winch', err);
            if (load === latestLoad.current) {
                setLoadError(err instanceof Error ? err.message : 'The winch could not be loaded.');
            }
        }
    }, [winchId]);

    useEffect(() => {
        // oxlint-disable-next-line react/set-state-in-effect
        void reload();
    }, [reload]);

    const value = useMemo(() => {
        const save = (log: Pick<DayLogPayload, 'type'> & Partial<DayLogPayload>) => postDayLogToDb({
            squadron_id: squadronId,
            winch_id: winchId,
            operator_sn: operatorSn,
            trainee: null,
            hours: null,
            ...log,
        });
        return {
            today,
            loadError,
            reload,
            finishDay: async (hours: number) => {
                await save({ type: 'finish_day', hours });
                await reload();
            },
            recordSignOn: async (trainee: string | null) => {
                await save({ type: 'sign_on', trainee });
                await reload();
            },
            recordDI: async (hours: number) => {
                await save({ type: 'di', hours });
            },
            recordCableCheck: async () => {
                await save({ type: 'cable_check' });
                await reload();
            },
        };
    }, [today, loadError, reload, squadronId, winchId, operatorSn]);

    return (
        <DayOpsContext.Provider value={value}>
            {children}
        </DayOpsContext.Provider>
    );
};
