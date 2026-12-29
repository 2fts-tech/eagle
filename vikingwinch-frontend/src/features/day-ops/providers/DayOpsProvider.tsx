import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Inspection, Remark, Repair, Today } from '../../../core/types';
import { ApiError } from '../../../core/http/fetchClient';
import { getToday, postCableCheck, postFinish, postInspection, postSignOn } from '../api/dayOpsClient';
import { useSessionIdentity } from '../../../app/hooks/useSessionIdentity';
import { DayOpsContext } from '../hooks/useDayOps';

/** A load can list a remark or a repair before the reply to it arrives. */
const withAdded = <Entry extends { id: string }>(entries: Entry[], added: Entry) =>
    entries.some(({ id }) => id === added.id) ? entries : [...entries, added];

export const DayOpsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const { winchId, operatorSn } = useSessionIdentity();
    const [today, setToday] = useState<Today | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const latestLoad = useRef(0);
    const [isSaving, setIsSaving] = useState(false);
    const [actionError, setActionError] = useState<string | null>(null);
    const saving = useRef(false);
    const savesMade = useRef(0);

    const reload = useCallback(async () => {
        const load = ++latestLoad.current;
        setLoadError(null);
        try {
            let loaded: Today;
            let savedBefore: number;
            do {
                savedBefore = savesMade.current;
                loaded = await getToday(winchId);
                // Anything else saved meanwhile may be missing from this reply, so ask again.
            } while (savedBefore !== savesMade.current);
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

    /** Returns what it tells the operator. */
    const handleFailure = useCallback(async (err: unknown, action = 'saved') => {
        console.error('Failed to save', err);
        const refused = err instanceof ApiError;
        const message = refused ? err.message : `The server could not be reached, so this may not have been ${action}.`;
        setActionError(message);
        if (refused) await reload(); // this screen may be out of date
        return message;
    }, [reload]);

    const saveLaunch = useCallback(async (request: () => Promise<void>) => {
        setActionError(null);
        try {
            await request();
            savesMade.current++;
        } catch (err) {
            await handleFailure(err);
        }
    }, [handleFailure]);

    /** Sends a change and makes it to the day on the screen. Resolves to why it was not saved, or null. */
    const saveChange = useCallback(async <Reply,>(
        request: () => Promise<Reply>, change: (day: Today, reply: Reply) => Today, action?: string,
    ) => {
        setActionError(null);
        try {
            const reply = await request();
            savesMade.current++;
            setToday(previous => previous && change(previous, reply));
            return null;
        } catch (err) {
            return handleFailure(err, action);
        }
    }, [handleFailure]);

    const saveRemark = useCallback((request: () => Promise<Remark>) => saveChange(request,
        (day, remark) => ({ ...day, remarks: withAdded(day.remarks, remark) })), [saveChange]);

    const saveRepair = useCallback((request: () => Promise<Repair>) => saveChange(request,
        (day, repair) => ({ ...day, repairs: withAdded(day.repairs, repair) })), [saveChange]);

    const removeRepair = useCallback((repairId: string, request: () => Promise<void>) => saveChange(request,
        day => ({ ...day, repairs: day.repairs.filter(({ id }) => id !== repairId) }), 'deleted'), [saveChange]);

    const takeStep = useCallback(async (send: () => Promise<Today>) => {
        // The ref is set at once, so it catches a second tap that lands before React re-renders.
        if (saving.current) return false;
        saving.current = true;
        setIsSaving(true);
        setActionError(null);
        const savedBefore = savesMade.current;
        try {
            const next = await send();
            // Anything else saved meanwhile may be missing from this reply, so keep the lists that have it.
            const keepLists = savedBefore !== savesMade.current;
            latestLoad.current++; // a load sent earlier is now out of date
            setLoadError(null);
            setToday(previous => keepLists && previous?.stage === next.stage && previous.day === next.day
                ? { ...next, launches: previous.launches, remarks: previous.remarks, repairs: previous.repairs }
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
        saveRemark,
        saveRepair,
        removeRepair,
        signInspection: (inspection: Inspection) => takeStep(() => postInspection(winchId, inspection)),
        recordSignOn: (traineeSn: string | null) => takeStep(() => postSignOn(winchId, traineeSn)),
        changeTrainee,
        recordCableCheck: () => takeStep(() => postCableCheck(winchId)),
        finishDay: (hours: number) => takeStep(() => postFinish(winchId, hours)),
    }), [today, loadError, reload, isSaving, actionError, saveLaunch, saveRemark, saveRepair, removeRepair, takeStep, changeTrainee, winchId]);

    return (
        <DayOpsContext.Provider value={value}>
            {children}
        </DayOpsContext.Provider>
    );
};
