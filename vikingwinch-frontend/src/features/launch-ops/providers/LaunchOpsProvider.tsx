import React, { useCallback, useMemo, useReducer, useRef, useState } from 'react';
import type { DrumLaunches, DrumPosition } from '../../../core/types';
import type { DerivedWinchState, LaunchPayload } from '../types';
import { launchReducer } from '../state/launchReducer';
import { postLaunchToDb, removeLaunchFromDb } from '../api/launchClient';
import { toLaunch } from '../api/launchMapper';
import { useSessionIdentity } from '../../../app/hooks/useSessionIdentity';
import { LaunchOpsContext } from '../hooks/useLaunchOps';

export interface LaunchOpsProviderProps {
    launches: DrumLaunches;
    children: React.ReactNode;
    activeLauncherSn?: string | null;
}

export const LaunchOpsProvider: React.FC<LaunchOpsProviderProps> = ({
    launches,
    children,
    activeLauncherSn = null,
}) => {
    const [state, dispatch] = useReducer(launchReducer, launches);
    const [loadedLaunches, setLoadedLaunches] = useState(launches);
    // Replaced while rendering, not in an effect, so the old counts are never drawn.
    if (launches !== loadedLaunches) {
        setLoadedLaunches(launches);
        dispatch({ type: 'REPLACE_LAUNCHES', payload: launches });
    }
    const { winchId, operatorSn, squadronId } = useSessionIdentity();
    // The ref is the guard: it is set synchronously, so it catches taps that
    // land before React re-renders. The state mirrors it to disable the buttons.
    const inFlightRef = useRef<Record<DrumPosition, boolean>>({ left: false, right: false });
    const [pendingDrums, setPendingDrums] = useState<Record<DrumPosition, boolean>>({ left: false, right: false });

    const setInFlight = useCallback((drum: DrumPosition, value: boolean) => {
        inFlightRef.current = { ...inFlightRef.current, [drum]: value };
        setPendingDrums(inFlightRef.current);
    }, []);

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

    const executeLaunch = useCallback(async (drum: DrumPosition, burn: boolean = false, traineeSnOverride?: string | null) => {
        const effectiveOperator = traineeSnOverride ?? activeLauncherSn ?? operatorSn;
        const payload: LaunchPayload = {
            squadron_id: squadronId,
            winch_id: winchId,
            operator_sn: effectiveOperator,
            drum,
            is_burn: burn,
        };
        if (inFlightRef.current[drum]) return;
        setInFlight(drum, true);
        try {
            const response = await postLaunchToDb(payload);
            dispatch({ type: 'RECORD_LAUNCH', payload: { drum, launch: toLaunch(response) } });
        } finally {
            setInFlight(drum, false);
        }
    }, [winchId, operatorSn, squadronId, activeLauncherSn, setInFlight]);

    const undoLaunch = useCallback(async (drum: DrumPosition) => {
        const record = drum === 'left' ? derived.leftLastRecord : derived.rightLastRecord;
        if (!record) throw new Error('No launches to undo');

        await removeLaunchFromDb(record.id);
        dispatch({ type: 'UNDO_LAUNCH', payload: { drum } });
    }, [derived]);

    return (
        <LaunchOpsContext.Provider
            value={{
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
