import React, { useMemo, useState } from 'react';
import { useSessionIdentity } from '../../../app/hooks/useSessionIdentity';
import { TraineeOpsContext } from '../hooks/useTraineeOps';

export interface TraineeOpsProviderProps {
    traineeSn: string | null;
    children: React.ReactNode;
}

export const TraineeOpsProvider: React.FC<TraineeOpsProviderProps> = ({ traineeSn, children }) => {
    const { operatorSn } = useSessionIdentity();
    const [activeLauncherSn, setActiveLauncher] = useState(operatorSn);
    const [currentTraineeSn, setCurrentTraineeSn] = useState(traineeSn);

    // Only a different trainee puts the operator back in charge. A reload with the same one must not,
    // or launches the trainee drives would be saved under the operator.
    if (traineeSn !== currentTraineeSn) {
        setCurrentTraineeSn(traineeSn);
        setActiveLauncher(operatorSn);
    }

    const value = useMemo(() => ({ activeLauncherSn, setActiveLauncher }), [activeLauncherSn]);

    return (
        <TraineeOpsContext.Provider value={value}>
            {children}
        </TraineeOpsContext.Provider>
    );
};
