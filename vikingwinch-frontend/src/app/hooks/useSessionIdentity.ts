import { createContext, useContext } from 'react';

export interface SessionIdentityContextType {
    squadronId: string;
    operatorSn: string;
    winchId: number;
}

export const SessionIdentityContext = createContext<SessionIdentityContextType | null>(null);

export const useSessionIdentity = (): SessionIdentityContextType => {
    const context = useContext(SessionIdentityContext);
    if (!context) {
        throw new Error('useSessionIdentity must be used within SessionIdentityProvider');
    }
    return context;
};
