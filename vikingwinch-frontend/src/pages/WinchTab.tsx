import {Alert, Box, Button, Snackbar, Stack, Typography} from '@mui/material';
import {SessionIdentityProvider} from '../app/providers/SessionIdentityProvider.tsx';
import {useSessionIdentity} from '../app/hooks/useSessionIdentity.ts';
import {exportLog} from '../app/utils/exportLog.ts';
import type {Today} from '../core/types';
import {DayOpsProvider} from '../features/day-ops/providers/DayOpsProvider.tsx';
import {useDayOps} from '../features/day-ops/hooks/useDayOps.ts';
import {FinishDayPanel} from '../features/day-ops/components/FinishDayPanel.tsx';
import {SignOnPanel} from '../features/day-ops/components/SignOnPanel.tsx';
import {SkylogValues} from '../features/day-ops/components/SkylogValues';
import {LaunchOpsProvider} from '../features/launch-ops/providers/LaunchOpsProvider.tsx';
import {useLaunchOps} from '../features/launch-ops/hooks/useLaunchOps.ts';
import {LaunchPanel} from '../features/launch-ops/components/LaunchPanel';
import {postRemark} from '../features/remarks-repairs/api/remarksClient.ts';
import {deleteRepair, postRepair} from '../features/remarks-repairs/api/repairsClient.ts';
import {RemarksPanel} from '../features/remarks-repairs/components/RemarksPanel.tsx';
import {RepairsPanel} from '../features/remarks-repairs/components/RepairsPanel.tsx';
import {TraineeOpsProvider} from '../features/trainee-ops/providers/TraineeOpsProvider.tsx';
import {useTraineeOps} from '../features/trainee-ops/hooks/useTraineeOps.ts';
import {TraineePanel} from '../features/trainee-ops/components/TraineePanel.tsx';
import {DailyInspectionPanel} from '../features/winch-ops/components/DailyInspectionPanel';
import {appBackgroundSx} from '../themes/styles.ts';

interface WinchTabProps {
    squadronId: string;
    operatorSn: string;
    winchId: number;
}

/** The screen for the stage the server says the day has reached. */
const StageScreen = ({today}: { today: Today }) => {
    const {squadronId, operatorSn, winchId} = useSessionIdentity();
    const {launches, derived, pendingDrums} = useLaunchOps();
    const {activeLauncherSn, setActiveLauncher} = useTraineeOps();
    const {isSaving, actionError, saveRemark, saveRepair, removeRepair, signInspection, changeTrainee, recordCableCheck} = useDayOps();

    switch (today.stage) {
        case 'inspection':
            return (
                <DailyInspectionPanel
                    broughtForward={today.brought_forward}
                    isSigning={isSaving}
                    onSign={signInspection}
                />
            );
        case 'sign_on':
            return <SignOnPanel signedOn={today.signed_on}/>;
        case 'launch':
            return (
                <LaunchPanel
                    cableCheckCompleted={today.cable_check_signed}
                    isSigningCableCheck={isSaving}
                    onSignCableCheck={recordCableCheck}
                >
                    <Stack direction="row" spacing={2}>
                        <RemarksPanel
                            launches={launches}
                            pendingDrums={pendingDrums}
                            remarks={today.remarks}
                            onSave={remark => saveRemark(() => postRemark(winchId, remark))}
                        />
                        <RepairsPanel
                            launches={launches}
                            pendingDrums={pendingDrums}
                            repairs={today.repairs}
                            onSave={repair => saveRepair(() => postRepair(winchId, repair))}
                            onDelete={id => removeRepair(id, () => deleteRepair(winchId, id))}
                        />
                    </Stack>
                    {/* Finish Day fills the row when it is the only one in it. */}
                    <Stack direction="row" spacing={2}>
                        <TraineePanel
                            operatorSn={operatorSn}
                            operatorName={today.signed_on?.operator.name ?? operatorSn}
                            traineeSn={today.signed_on?.trainee_sn ?? null}
                            activeDriverSn={activeLauncherSn}
                            setActiveDriver={setActiveLauncher}
                            isSaving={isSaving}
                            error={actionError}
                            onChangeTrainee={changeTrainee}
                        />
                        <FinishDayPanel diHours={today.inspection_hours}/>
                    </Stack>
                </LaunchPanel>
            );
        case 'finished':
            return (
                <SkylogValues
                    winchId={winchId}
                    squadron={squadronId}
                    leftTotal={(today.brought_forward.left ?? 0) + derived.leftLaunches}
                    rightTotal={(today.brought_forward.right ?? 0) + derived.rightLaunches}
                    finishHours={today.finish_hours}
                    onExportLog={() => exportLog(winchId, today.day)}
                />
            );
    }
};

const LaunchDay = ({today}: { today: Today }) => {
    const {activeLauncherSn} = useTraineeOps();
    const {saveLaunch} = useDayOps();
    return (
        <LaunchOpsProvider launches={today.launches} activeLauncherSn={activeLauncherSn} save={saveLaunch}>
            <StageScreen today={today}/>
        </LaunchOpsProvider>
    );
};

const LoadedDay = () => {
    const {today, loadError, reload} = useDayOps();

    if (today) {
        return (
            <TraineeOpsProvider
                signedOnSn={today.signed_on?.operator.service_no ?? null}
                traineeSn={today.signed_on?.trainee_sn ?? null}
            >
                <LaunchDay today={today}/>
            </TraineeOpsProvider>
        );
    }
    if (loadError) {
        return (
            <Box sx={{display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2}}>
                <Typography color="error">{loadError}</Typography>
                <Button variant="contained" onClick={reload}>Try again</Button>
            </Box>
        );
    }
    return null;
};

/** Over the screen, because the panel that was used may be out of sight or replaced by the next one. */
const ActionError = () => {
    const {actionError, clearActionError} = useDayOps();
    return actionError && (
        // Behind an open pop-up, which shows its own errors. Any other error is still here when it closes.
        <Snackbar open sx={{zIndex: ({zIndex}) => zIndex.modal - 1}}>
            <Alert severity="error" variant="filled" onClose={clearActionError}>{actionError}</Alert>
        </Snackbar>
    );
};

export const WinchTab = ({squadronId, operatorSn, winchId}: WinchTabProps) => (
    <SessionIdentityProvider squadronId={squadronId} operatorSn={operatorSn} winchId={winchId}>
        <DayOpsProvider>
            <Box sx={appBackgroundSx}>
                <LoadedDay/>
                <ActionError/>
            </Box>
        </DayOpsProvider>
    </SessionIdentityProvider>
);
