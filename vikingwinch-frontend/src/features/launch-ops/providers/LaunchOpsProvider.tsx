import React, { useCallback, useMemo, useReducer, useRef, useState } from 'react';
import type { DrumLaunches, DrumPosition } from '../../../core/types';
import type { DerivedWinchState } from '../types';
import { launchReducer } from '../state/launchReducer';
import { postLaunchToDb, removeLaunchFromDb } from '../api/launchClient';
import { useSessionIdentity } from '../../../app/hooks/useSessionIdentity';
import { LaunchOpsContext } from '../hooks/useLaunchOps';

export interface LaunchOpsProviderProps {
    launches: DrumLaunches;
    children: React.ReactNode;
    activeLauncherSn: string;
    /** Sends a launch or an undo and deals with a failure. Must not throw. The drum is disabled until it is done. */
    save: (request: () => Promise<void>) => Promise<void>;
}

export const LaunchOpsProvider: React.FC<LaunchOpsProviderProps> = ({
    launches,
    children,
    activeLauncherSn,
    save,
}) => {
    const [state, dispatch] = useReducer(launchReducer, launches);
    const [loadedLaunches, setLoadedLaunches] = useState(launches);
    // Replaced while rendering, not in an effect, so the old counts are never drawn.
    if (launches !== loadedLaunches) {
        setLoadedLaunches(launches);
        dispatch({ type: 'REPLACE_LAUNCHES', payload: launches });
    }
    const { winchId } = useSessionIdentity();
    // The ref is the guard: it is set synchronously, so it catches taps that
    // land before React re-renders. The state mirrors it to disable the buttons.
    const inFlightRef = useRef<Record<DrumPosition, boolean>>({ left: false, right: false });
    const [pendingDrums, setPendingDrums] = useState<Record<DrumPosition, boolean>>({ left: false, right: false });

    const send = useCallback(async (drum: DrumPosition, request: () => Promise<void>) => {
        if (inFlightRef.current[drum]) return;
        const setInFlight = (value: boolean) => {
            inFlightRef.current = { ...inFlightRef.current, [drum]: value };
            setPendingDrums(inFlightRef.current);
        };
        setInFlight(true);
        await save(request);
        setInFlight(false);
    }, [save]);

    const derived = useMemo<DerivedWinchState>(() => {
        const leftTotal = state.left.length;
        const rightTotal = state.right.length;
        const leftLaunches = state.left.filter(launch => !launch.is_burn).length;
        const rightLaunches = state.right.filter(launch => !launch.is_burn).length;
        const leftLastRecord = state.left.at(-1);
        const rightLastRecord = state.right.at(-1);
        const leftLast = leftLastRecord?.launched_at ?? null;
        const rightLast = rightLastRecord?.launched_at ?? null;

        let lastDrum: DrumPosition | null = null;
        if (leftLastRecord || rightLastRecord) {
            if (!leftLastRecord) lastDrum = 'right';
            else if (!rightLastRecord) lastDrum = 'left';
            else {
                const leftTime = leftLast ? new Date(leftLast).getTime() : 0;
                const rightTime = rightLast ? new Date(rightLast).getTime() : 0;
                lastDrum = leftTime > rightTime ? 'left' : 'right';
            }
        }

        return {
            leftTotal,
            rightTotal,
            leftLaunches,
            rightLaunches,
            leftLast,
            rightLast,
            lastDrum,
            leftLastRecord,
            rightLastRecord,
        };
    }, [state]);

    const executeLaunch = useCallback((drum: DrumPosition, burn: boolean = false) => send(drum, async () => {
        const launch = await postLaunchToDb(winchId, { drum, is_burn: burn, driver_sn: activeLauncherSn });
        dispatch({ type: 'RECORD_LAUNCH', payload: { drum, launch } });
    }), [send, winchId, activeLauncherSn]);

    const undoLaunch = useCallback((drum: DrumPosition) => send(drum, async () => {
        const record = drum === 'left' ? derived.leftLastRecord : derived.rightLastRecord;
        if (!record) return;
        await removeLaunchFromDb(winchId, record.id);
        dispatch({ type: 'UNDO_LAUNCH', payload: { drum, launchId: record.id } });
    }), [send, winchId, derived]);

    return (
        <LaunchOpsContext.Provider
            value={{
                launches: state,
                derived,
                pendingDrums,
                executeLaunch,
                undoLaunch,
            }}
        >
            {children}
        </LaunchOpsContext.Provider>
    );
};
