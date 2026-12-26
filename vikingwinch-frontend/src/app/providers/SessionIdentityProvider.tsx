import React, { useMemo } from 'react';
import { SessionIdentityContext, type SessionIdentityContextType } from '../hooks/useSessionIdentity';

export interface SessionIdentityProviderProps extends SessionIdentityContextType {
    children: React.ReactNode;
}

export const SessionIdentityProvider: React.FC<SessionIdentityProviderProps> = ({
    squadronId,
    operatorSn,
    winchId,
    children,
}) => {
    const value = useMemo(() => ({ squadronId, operatorSn, winchId }), [squadronId, operatorSn, winchId]);

    return (
        <SessionIdentityContext.Provider value={value}>
            {children}
        </SessionIdentityContext.Provider>
    );
};
