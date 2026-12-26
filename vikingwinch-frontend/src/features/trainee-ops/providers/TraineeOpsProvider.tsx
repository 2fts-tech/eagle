import React, { useMemo, useState } from 'react';
import { useSessionIdentity } from '../../../app/hooks/useSessionIdentity';
import { TraineeOpsContext } from '../hooks/useTraineeOps';

export interface TraineeOpsProviderProps {
    signedOnSn: string | null;
    traineeSn: string | null;
    children: React.ReactNode;
}

export const TraineeOpsProvider: React.FC<TraineeOpsProviderProps> = ({ signedOnSn, traineeSn, children }) => {
    const { operatorSn } = useSessionIdentity();
    const [activeLauncherSn, setActiveLauncher] = useState(operatorSn);
    const [current, setCurrent] = useState({ signedOnSn, traineeSn });

    // Only a different sign-on puts the operator back in charge. A reload with the same people must not,
    // or launches the trainee drives would be saved under the operator.
    if (signedOnSn !== current.signedOnSn || traineeSn !== current.traineeSn) {
        setCurrent({ signedOnSn, traineeSn });
        setActiveLauncher(operatorSn);
    }

    const value = useMemo(() => ({ activeLauncherSn, setActiveLauncher }), [activeLauncherSn]);

    return (
        <TraineeOpsContext.Provider value={value}>
            {children}
        </TraineeOpsContext.Provider>
    );
};
