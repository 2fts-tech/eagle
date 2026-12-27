import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { SessionIdentityProvider } from './SessionIdentityProvider';
import { useSessionIdentity } from '../hooks/useSessionIdentity';

describe('SessionIdentityProvider', () => {
    it('throws error when useSessionIdentity is used outside provider', () => {
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        expect(() => renderHook(() => useSessionIdentity()))
            .toThrow('useSessionIdentity must be used within SessionIdentityProvider');

        consoleSpy.mockRestore();
    });

    it('tells everything inside it who is signed in and which winch is open', () => {
        const wrapper = ({ children }: { children: ReactNode }) => (
            <SessionIdentityProvider squadronId="621 VGS" operatorSn="OP-1234" winchId={7}>{children}</SessionIdentityProvider>
        );

        const { result } = renderHook(() => useSessionIdentity(), { wrapper });

        expect(result.current).toEqual({ squadronId: '621 VGS', operatorSn: 'OP-1234', winchId: 7 });
    });
});
