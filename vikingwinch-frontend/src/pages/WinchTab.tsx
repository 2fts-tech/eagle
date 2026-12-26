import {useState} from 'react';
import {Alert, Box, Button, Snackbar, Typography} from '@mui/material';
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
import {RemarksRepairsPanel} from '../features/remarks-repairs/components/RemarksRepairsPanel.tsx';
import {TraineeOpsProvider} from '../features/trainee-ops/providers/TraineeOpsProvider.tsx';
import {useTraineeOps} from '../features/trainee-ops/hooks/useTraineeOps.ts';
import {TraineeWing} from '../features/trainee-ops/components/TraineeWing.tsx';
import {TraineeAssignmentPanel} from '../features/trainee-ops/components/TraineeAssignmentPanel.tsx';
import {DailyInspectionPanel} from '../features/winch-ops/components/DailyInspectionPanel';
import {appBackgroundSx, wingDockSx} from '../themes/styles.ts';

interface WinchTabProps {
    squadronId: string;
    operatorSn: string;
    winchId: number;
}

/** The screen for the stage the server says the day has reached. */
const StageScreen = ({today}: { today: Today }) => {
    const {squadronId, operatorSn, winchId} = useSessionIdentity();
    const {derived} = useLaunchOps();
    const {activeLauncherSn, setActiveLauncher} = useTraineeOps();
    const {reload, isSaving, signInspection, recordSignOn, recordCableCheck} = useDayOps();
    const [wingOpen, setWingOpen] = useState(false);
    const trainee = today.signed_on?.trainee ?? null;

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
            return <SignOnPanel signedOn={today.signed_on} crew={today.crew}/>;
        case 'launch':
            return (
                <Box sx={{position: 'relative', width: '100%', maxWidth: 540}}>
                    <LaunchPanel
                        cableCheckCompleted={today.cable_check_signed}
                        isSigningCableCheck={isSaving}
                        onSignCableCheck={recordCableCheck}
                    >
                        <RemarksRepairsPanel winchId={winchId} onRefused={reload} crew={today.crew} derived={derived}/>
                        <FinishDayPanel diHours={today.inspection_hours}/>
                    </LaunchPanel>
                    <Box sx={wingDockSx}>
                        <TraineeWing
                            open={wingOpen}
                            onToggle={() => setWingOpen(o => !o)}
                            isLoading={false}
                            squadron={squadronId}
                            operatorSn={operatorSn}
                            operatorName={today.signed_on?.operator.name ?? operatorSn}
                            traineeSn={trainee?.service_no ?? null}
                            traineeName={trainee?.name}
                            ActiveDriverSn={activeLauncherSn}
                            setActiveDriver={setActiveLauncher}
                        >
                            <TraineeAssignmentPanel
                                isLoading={isSaving}
                                recordSignOn={recordSignOn}
                                crew={today.crew}
                                operatorSn={operatorSn}
                                trainee={trainee}
                            />
                        </TraineeWing>
                    </Box>
                </Box>
            );
        case 'finished':
            return (
                <SkylogValues
                    winchId={winchId}
                    squadron={squadronId}
                    leftLaunches={derived.leftLaunches}
                    rightLaunches={derived.rightLaunches}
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
                traineeSn={today.signed_on?.trainee?.service_no ?? null}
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
        <Snackbar open>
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
