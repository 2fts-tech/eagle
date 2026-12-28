import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Inspection, Today } from '../../../core/types';
import { ApiError } from '../../../core/http/fetchClient';
import { getToday, postCableCheck, postFinish, postInspection, postSignOn } from '../api/dayOpsClient';
import { useSessionIdentity } from '../../../app/hooks/useSessionIdentity';
import { DayOpsContext } from '../hooks/useDayOps';

export const DayOpsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const { winchId, operatorSn } = useSessionIdentity();
    const [today, setToday] = useState<Today | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const latestLoad = useRef(0);
    const [isSaving, setIsSaving] = useState(false);
    const [actionError, setActionError] = useState<string | null>(null);
    const saving = useRef(false);
    const launchesSaved = useRef(0);

    const reload = useCallback(async () => {
        const load = ++latestLoad.current;
        setLoadError(null);
        try {
            let loaded: Today;
            let savedBefore: number;
            do {
                savedBefore = launchesSaved.current;
                loaded = await getToday(winchId);
                // A launch or an undo saved meanwhile may be missing from this reply, so ask again.
            } while (savedBefore !== launchesSaved.current);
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

    const handleFailure = useCallback(async (err: unknown) => {
        console.error('Failed to save', err);
        if (err instanceof ApiError) {
            // Refused, so this screen may be out of date.
            setActionError(err.message);
            await reload();
        } else {
            setActionError('The server could not be reached, so this may not have been saved.');
        }
    }, [reload]);

    const saveLaunch = useCallback(async (request: () => Promise<void>) => {
        setActionError(null);
        try {
            await request();
            launchesSaved.current++;
        } catch (err) {
            await handleFailure(err);
        }
    }, [handleFailure]);

    const takeStep = useCallback(async (send: () => Promise<Today>) => {
        // The ref is set at once, so it catches a second tap that lands before React re-renders.
        if (saving.current) return false;
        saving.current = true;
        setIsSaving(true);
        setActionError(null);
        const savedBefore = launchesSaved.current;
        try {
            const next = await send();
            // A launch or an undo saved meanwhile may be missing from this reply, so keep the lists that have it.
            const keepLaunches = savedBefore !== launchesSaved.current;
            latestLoad.current++; // a load sent earlier is now out of date
            setLoadError(null);
            setToday(previous => keepLaunches && previous?.stage === next.stage && previous.day === next.day
                ? { ...next, launches: previous.launches }
                : next);
            return true;
        } catch (err) {
            await handleFailure(err);
            return false;
        } finally {
            saving.current = false;
            setIsSaving(false);
        }
    }, [handleFailure]);

    /** Signing on takes the winch over, which someone changing their trainee on an old screen does not mean to do. */
    const changeTrainee = useCallback((traineeSn: string | null) => takeStep(async () => {
        const { signed_on } = await getToday(winchId);
        if (signed_on && signed_on.operator.service_no !== operatorSn) {
            throw new ApiError(403, 'Another operator has signed on to this winch');
        }
        return postSignOn(winchId, traineeSn);
    }), [takeStep, winchId, operatorSn]);

    const value = useMemo(() => ({
        today,
        loadError,
        reload,
        isSaving,
        actionError,
        clearActionError: () => setActionError(null),
        saveLaunch,
        signInspection: (inspection: Inspection) => takeStep(() => postInspection(winchId, inspection)),
        recordSignOn: (traineeSn: string | null) => takeStep(() => postSignOn(winchId, traineeSn)),
        changeTrainee,
        recordCableCheck: () => takeStep(() => postCableCheck(winchId)),
        finishDay: (hours: number) => takeStep(() => postFinish(winchId, hours)),
    }), [today, loadError, reload, isSaving, actionError, saveLaunch, takeStep, changeTrainee, winchId]);

    return (
        <DayOpsContext.Provider value={value}>
            {children}
        </DayOpsContext.Provider>
    );
};
