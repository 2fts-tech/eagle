import {useEffect} from 'react';
import {beforeEach, describe, expect, it, vi} from 'vitest';
import {act, render, screen} from '@testing-library/react';
import {LaunchOpsProvider} from '../providers/LaunchOpsProvider';
import {useLaunchOps} from './useLaunchOps';
import {SessionIdentityProvider} from '../../../app/providers/SessionIdentityProvider';
import {postLaunchToDb, removeLaunchFromDb} from '../api/launchClient';
import type {LaunchResponse} from '../types';
import type {DrumLaunches} from '../../../core/types';
import {deferred} from '../../../test/deferred';
import {makeLaunch} from '../../../test/today';

vi.mock('../api/launchClient', () => ({
    postLaunchToDb: vi.fn(),
    removeLaunchFromDb: vi.fn(),
}));

let opsContext: ReturnType<typeof useLaunchOps> | null = null;

const ConsumerComponent = () => {
    const context = useLaunchOps();
    useEffect(() => {
        opsContext = context;
    });
    return (
        <div>
            <span data-testid="left-total">{context.derived.leftTotal}</span>
            <span data-testid="right-total">{context.derived.rightTotal}</span>
            <span data-testid="left-launches">{context.derived.leftLaunches}</span>
            <span data-testid="right-launches">{context.derived.rightLaunches}</span>
            <span data-testid="last-drum">{context.derived.lastDrum ?? 'none'}</span>
            <span data-testid="pending-left">{String(context.pendingDrums.left)}</span>
            <span data-testid="pending-right">{String(context.pendingDrums.right)}</span>
        </div>
    );
};

const getOpsContext = (): ReturnType<typeof useLaunchOps> => {
    if (!opsContext) {
        throw new Error('opsContext is not initialized');
    }
    return opsContext;
};

const NONE: DrumLaunches = {left: [], right: []};

const withLaunches = (launches: DrumLaunches) => (
    <SessionIdentityProvider squadronId="621 VGS" operatorSn="OP-1234" winchId={1}>
        <LaunchOpsProvider launches={launches} activeLauncherSn={null}>
            <ConsumerComponent/>
        </LaunchOpsProvider>
    </SessionIdentityProvider>
);

const renderWithProviders = (launches: DrumLaunches = NONE) => {
    opsContext = null;
    return render(withLaunches(launches));
};

const launchResponse = (launchId: number, drum: 'left' | 'right'): LaunchResponse => ({
    launch_id: launchId,
    launch_number: launchId,
    timestamp: '2026-09-16T10:00:00Z',
    drum,
    operator_sn: 'OP-1234',
    squadron_id: '621 VGS',
    winch_id: 1,
});

describe('useLaunchOps', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        opsContext = null;
    });

    it('throws error when used outside LaunchOpsProvider', () => {
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        expect(() => {
            render(<ConsumerComponent />);
        }).toThrow('useLaunchOps must be used within LaunchOpsProvider');

        consoleSpy.mockRestore();
    });

    it('initializes with empty histories and zero derived counts', () => {
        renderWithProviders();

        expect(screen.getByTestId('left-total')).toHaveTextContent('0');
        expect(screen.getByTestId('right-total')).toHaveTextContent('0');
        expect(screen.getByTestId('left-launches')).toHaveTextContent('0');
        expect(screen.getByTestId('right-launches')).toHaveTextContent('0');
        expect(screen.getByTestId('last-drum')).toHaveTextContent('none');
        expect(getOpsContext().derived.leftLast).toBeNull();
        expect(getOpsContext().derived.rightLast).toBeNull();
    });

    it('successfully executes a launch and updates history & derived values', async () => {
        const mockResponse: LaunchResponse = {
            launch_id: 10,
            launch_number: 1,
            timestamp: '2026-09-16T10:00:00Z',
            drum: 'left',
            operator_sn: 'OP-1234',
            squadron_id: '621 VGS',
            winch_id: 1,
        };
        vi.mocked(postLaunchToDb).mockResolvedValue(mockResponse);

        renderWithProviders();

        await act(async () => {
            await getOpsContext().executeLaunch('left', false);
        });

        expect(postLaunchToDb).toHaveBeenCalledWith({
            squadron_id: '621 VGS',
            winch_id: 1,
            operator_sn: 'OP-1234',
            drum: 'left',
            is_burn: false,
        });

        expect(screen.getByTestId('left-total')).toHaveTextContent('1');
        expect(screen.getByTestId('left-launches')).toHaveTextContent('1');
        expect(screen.getByTestId('last-drum')).toHaveTextContent('left');
    });

    it('handles burn launches correctly by excluding from launches count', async () => {
        const mockResponse: LaunchResponse = {
            launch_id: 11,
            launch_number: null,
            timestamp: '2026-09-16T10:05:00Z',
            drum: 'right',
            operator_sn: 'OP-1234',
            squadron_id: '621 VGS',
            winch_id: 1,
        };
        vi.mocked(postLaunchToDb).mockResolvedValue(mockResponse);

        renderWithProviders();

        await act(async () => {
            await getOpsContext().executeLaunch('right', true);
        });

        expect(screen.getByTestId('right-total')).toHaveTextContent('1');
        expect(screen.getByTestId('right-launches')).toHaveTextContent('0');
        expect(screen.getByTestId('last-drum')).toHaveTextContent('right');
    });

    it('throws error in undoLaunch when no launch exists for that drum', async () => {
        renderWithProviders();

        await expect(getOpsContext().undoLaunch('left')).rejects.toThrow('No launches to undo');
        await expect(getOpsContext().undoLaunch('right')).rejects.toThrow('No launches to undo');
    });

    it('successfully undos a launch on left drum and right drum', async () => {
        const leftResponse: LaunchResponse = {
            launch_id: 50,
            launch_number: 1,
            timestamp: '2026-09-16T10:00:00Z',
            drum: 'left',
            operator_sn: 'OP-1234',
            squadron_id: '621 VGS',
            winch_id: 1,
        };
        const rightResponse: LaunchResponse = {
            launch_id: 51,
            launch_number: 2,
            timestamp: '2026-09-16T10:10:00Z',
            drum: 'right',
            operator_sn: 'OP-1234',
            squadron_id: '621 VGS',
            winch_id: 1,
        };
        vi.mocked(postLaunchToDb).mockResolvedValueOnce(leftResponse).mockResolvedValueOnce(rightResponse);
        vi.mocked(removeLaunchFromDb).mockResolvedValue(undefined);

        renderWithProviders();

        await act(async () => {
            await getOpsContext().executeLaunch('left', false);
            await getOpsContext().executeLaunch('right', false);
        });
        expect(screen.getByTestId('left-total')).toHaveTextContent('1');
        expect(screen.getByTestId('right-total')).toHaveTextContent('1');

        await act(async () => {
            await getOpsContext().undoLaunch('right');
        });
        expect(removeLaunchFromDb).toHaveBeenCalledWith('51');
        expect(screen.getByTestId('right-total')).toHaveTextContent('0');

        await act(async () => {
            await getOpsContext().undoLaunch('left');
        });
        expect(removeLaunchFromDb).toHaveBeenCalledWith('50');
        expect(screen.getByTestId('left-total')).toHaveTextContent('0');
    });

    it.each([
        ['left', {left: [makeLaunch('1')], right: []}],
        ['right', {left: [], right: [makeLaunch('1')]}],
        ['left', {
            left: [makeLaunch('1', {launched_at: '2026-09-16T09:30:00Z'})],
            right: [makeLaunch('2', {launched_at: '2026-09-16T09:10:00Z'})],
        }],
        ['right', {
            left: [makeLaunch('1', {launched_at: '2026-09-16T09:00:00Z'})],
            right: [makeLaunch('2', {launched_at: '2026-09-16T09:10:00Z'})],
        }],
    ])('finds that the last drum used was the %s', (drum, launches) => {
        renderWithProviders(launches);

        expect(screen.getByTestId('last-drum')).toHaveTextContent(drum);
    });

    it('shows the launches it is given, on the first render', () => {
        const totals: string[] = [];
        const Probe = () => {
            totals.push(`${useLaunchOps().derived.leftTotal}`);
            return null;
        };
        render(
            <SessionIdentityProvider squadronId="621 VGS" operatorSn="OP-1234" winchId={1}>
                <LaunchOpsProvider launches={{left: [makeLaunch('1')], right: []}} activeLauncherSn={null}><Probe/></LaunchOpsProvider>
            </SessionIdentityProvider>
        );

        expect(totals[0]).toBe('1');
    });

    it('keeps a launch it recorded until it is given new lists', async () => {
        vi.mocked(postLaunchToDb).mockResolvedValue(launchResponse(10, 'left'));
        const launches = {left: [makeLaunch('9')], right: []};
        const {rerender} = renderWithProviders(launches);
        await act(() => getOpsContext().executeLaunch('left'));

        rerender(withLaunches(launches));
        expect(screen.getByTestId('left-total')).toHaveTextContent('2');

        rerender(withLaunches({left: [], right: [makeLaunch('11')]}));
        expect(screen.getByTestId('left-total')).toHaveTextContent('0');
        expect(screen.getByTestId('right-total')).toHaveTextContent('1');
    });

    it('counts a launch once when a reload lists it before its own reply arrives', async () => {
        const reply = deferred<LaunchResponse>();
        vi.mocked(postLaunchToDb).mockReturnValue(reply.promise);
        const {rerender} = renderWithProviders();
        let launching: Promise<void> = Promise.resolve();
        act(() => { launching = getOpsContext().executeLaunch('left'); });

        rerender(withLaunches({left: [makeLaunch('10')], right: []}));
        await act(async () => {
            reply.resolve(launchResponse(10, 'left'));
            await launching;
        });

        expect(screen.getByTestId('left-total')).toHaveTextContent('1');
    });

    it('sends one request per drum while a launch on that drum is pending', async () => {
        const pending = deferred<LaunchResponse>();
        vi.mocked(postLaunchToDb).mockReturnValue(pending.promise);
        renderWithProviders();

        let calls: Promise<void>[] = [];
        act(() => {
            const ops = getOpsContext();
            // Taps that land before React re-renders all see the same context.
            calls = [ops.executeLaunch('left'), ops.executeLaunch('left'), ops.executeLaunch('left', true)];
        });

        expect(postLaunchToDb).toHaveBeenCalledTimes(1);
        expect(screen.getByTestId('pending-left')).toHaveTextContent('true');

        await act(async () => {
            pending.resolve(launchResponse(10, 'left'));
            await Promise.all(calls);
        });

        expect(screen.getByTestId('pending-left')).toHaveTextContent('false');
        expect(screen.getByTestId('left-total')).toHaveTextContent('1');
    });

    it('lets the other drum launch while one drum is pending', async () => {
        const leftPending = deferred<LaunchResponse>();
        vi.mocked(postLaunchToDb)
            .mockReturnValueOnce(leftPending.promise)
            .mockResolvedValueOnce(launchResponse(11, 'right'));
        renderWithProviders();

        let leftCall: Promise<void> = Promise.resolve();
        act(() => {
            leftCall = getOpsContext().executeLaunch('left');
        });
        await act(async () => {
            await getOpsContext().executeLaunch('right');
        });

        expect(postLaunchToDb).toHaveBeenCalledTimes(2);
        expect(screen.getByTestId('pending-left')).toHaveTextContent('true');
        expect(screen.getByTestId('pending-right')).toHaveTextContent('false');

        await act(async () => {
            leftPending.resolve(launchResponse(10, 'left'));
            await leftCall;
        });
    });

    it('accepts a new launch on a drum after its previous launch failed', async () => {
        vi.mocked(postLaunchToDb)
            .mockRejectedValueOnce(new Error('Network down'))
            .mockResolvedValueOnce(launchResponse(12, 'left'));
        renderWithProviders();

        await act(async () => {
            await expect(getOpsContext().executeLaunch('left')).rejects.toThrow('Network down');
        });
        expect(screen.getByTestId('pending-left')).toHaveTextContent('false');

        await act(async () => {
            await getOpsContext().executeLaunch('left');
        });

        expect(postLaunchToDb).toHaveBeenCalledTimes(2);
        expect(screen.getByTestId('left-total')).toHaveTextContent('1');
    });
});
