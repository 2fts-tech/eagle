import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Inspection, Today } from '../../../core/types';
import { ApiError } from '../../../core/http/fetchClient';
import { getToday, postCableCheck, postFinish, postInspection, postSignOn } from '../api/dayOpsClient';
import { useSessionIdentity } from '../../../app/hooks/useSessionIdentity';
import { DayOpsContext } from '../hooks/useDayOps';

export const DayOpsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const { winchId } = useSessionIdentity();
    const [today, setToday] = useState<Today | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const latestLoad = useRef(0);
    const [isSaving, setIsSaving] = useState(false);
    const [actionError, setActionError] = useState<string | null>(null);
    const saving = useRef(false);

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

    const takeStep = useCallback(async (send: () => Promise<Today>, keepLaunches = false) => {
        // The ref is set at once, so it catches a second tap that lands before React re-renders.
        if (saving.current) return false;
        saving.current = true;
        setIsSaving(true);
        setActionError(null);
        try {
            const next = await send();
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

    const value = useMemo(() => ({
        today,
        loadError,
        reload,
        isSaving,
        actionError,
        clearActionError: () => setActionError(null),
        handleFailure,
        signInspection: (inspection: Inspection) => takeStep(() => postInspection(winchId, inspection)),
        // Changing trainee part way through the day keeps the launch lists, as a launch may be on its way.
        recordSignOn: (traineeSn: string | null) => takeStep(() => postSignOn(winchId, traineeSn), true),
        recordCableCheck: () => takeStep(() => postCableCheck(winchId)),
        finishDay: (hours: number) => takeStep(() => postFinish(winchId, hours)),
    }), [today, loadError, reload, isSaving, actionError, handleFailure, takeStep, winchId]);

    return (
        <DayOpsContext.Provider value={value}>
            {children}
        </DayOpsContext.Provider>
    );
};
