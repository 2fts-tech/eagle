import {useEffect} from 'react';
import {beforeEach, describe, expect, it, vi} from 'vitest';
import {act, render, screen} from '@testing-library/react';
import {LaunchOpsProvider} from '../providers/LaunchOpsProvider';
import {useLaunchOps} from './useLaunchOps';
import {SessionIdentityProvider} from '../../../app/providers/SessionIdentityProvider';
import {postLaunchToDb, removeLaunchFromDb} from '../api/launchClient';
import type {DrumLaunches, Launch} from '../../../core/types';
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

const onFailure = vi.fn();
const save = async (request: () => Promise<void>) => {
    try {
        await request();
    } catch (error) {
        await onFailure(error);
    }
};
const NONE: DrumLaunches = {left: [], right: []};

const withLaunches = (launches: DrumLaunches) => (
    <SessionIdentityProvider squadronId="621 VGS" operatorSn="OP1" winchId={1}>
        <LaunchOpsProvider launches={launches} activeLauncherSn="OP2" save={save}>
            <ConsumerComponent/>
        </LaunchOpsProvider>
    </SessionIdentityProvider>
);

const renderWithProviders = (launches: DrumLaunches = NONE) => {
    opsContext = null;
    return render(withLaunches(launches));
};

describe('useLaunchOps', () => {
    beforeEach(() => {
        vi.resetAllMocks();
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

    it.each([
        ['a launch', false, {}, '1'],
        ['a burn, which is not counted as a launch', true, {number: null, is_burn: true}, '0'],
    ])('records %s under the active driver', async (_name, burn, saved, counted) => {
        vi.mocked(postLaunchToDb).mockResolvedValue(makeLaunch('10', saved));
        renderWithProviders();

        await act(() => getOpsContext().executeLaunch('left', burn));

        expect(postLaunchToDb).toHaveBeenCalledExactlyOnceWith(1, {drum: 'left', is_burn: burn, driver_sn: 'OP2'});
        expect(screen.getByTestId('left-total')).toHaveTextContent('1');
        expect(screen.getByTestId('left-launches')).toHaveTextContent(counted);
        expect(screen.getByTestId('last-drum')).toHaveTextContent('left');
    });

    it('undoes the latest launch on the drum', async () => {
        vi.mocked(removeLaunchFromDb).mockResolvedValue(undefined);
        renderWithProviders({left: [makeLaunch('1'), makeLaunch('3')], right: [makeLaunch('2')]});

        await act(() => getOpsContext().undoLaunch('left'));

        expect(removeLaunchFromDb).toHaveBeenCalledExactlyOnceWith(1, '3');
        expect(getOpsContext().derived.leftLastRecord?.id).toBe('1');
        expect(getOpsContext().launches).toEqual({left: [makeLaunch('1')], right: [makeLaunch('2')]});
        expect(screen.getByTestId('right-total')).toHaveTextContent('1');
    });

    it('has nothing to undo on an empty drum', async () => {
        renderWithProviders();

        await act(() => getOpsContext().undoLaunch('left'));

        expect(removeLaunchFromDb).not.toHaveBeenCalled();
        expect(onFailure).not.toHaveBeenCalled();
    });

    it('ignores another tap on the drum while an undo is being sent', async () => {
        const reply = deferred<void>();
        vi.mocked(removeLaunchFromDb).mockReturnValue(reply.promise);
        renderWithProviders({left: [makeLaunch('1'), makeLaunch('2')], right: []});

        act(() => {
            const ops = getOpsContext();
            void ops.undoLaunch('left');
            void ops.undoLaunch('left');
            void ops.executeLaunch('left');
        });

        expect(removeLaunchFromDb).toHaveBeenCalledOnce();
        expect(postLaunchToDb).not.toHaveBeenCalled();
        expect(screen.getByTestId('pending-left')).toHaveTextContent('true');

        await act(async () => reply.resolve());
        expect(screen.getByTestId('pending-left')).toHaveTextContent('false');
        expect(screen.getByTestId('left-total')).toHaveTextContent('1');
    });

    it('removes only the undone launch when a reload has already left it out', async () => {
        const reply = deferred<void>();
        vi.mocked(removeLaunchFromDb).mockReturnValue(reply.promise);
        const {rerender} = renderWithProviders({left: [makeLaunch('1'), makeLaunch('2')], right: []});
        act(() => { void getOpsContext().undoLaunch('left'); });

        rerender(withLaunches({left: [makeLaunch('1')], right: []}));
        await act(async () => reply.resolve());

        expect(screen.getByTestId('left-total')).toHaveTextContent('1');
    });

    it.each([
        ['launch', () => vi.mocked(postLaunchToDb), () => getOpsContext().executeLaunch('left')],
        ['undo', () => vi.mocked(removeLaunchFromDb), () => getOpsContext().undoLaunch('left')],
    ] as const)('passes on a %s that failed, and keeps the drum disabled until that is dealt with', async (_name, request, take) => {
        const error = new Error('refused');
        const handled = deferred<void>();
        request().mockRejectedValue(error);
        onFailure.mockReturnValue(handled.promise);
        renderWithProviders({left: [makeLaunch('1')], right: []});

        await act(async () => { void take(); });

        expect(onFailure).toHaveBeenCalledExactlyOnceWith(error);
        expect(screen.getByTestId('pending-left')).toHaveTextContent('true');
        expect(screen.getByTestId('left-total')).toHaveTextContent('1');

        await act(async () => handled.resolve());
        expect(screen.getByTestId('pending-left')).toHaveTextContent('false');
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
                <LaunchOpsProvider launches={{left: [makeLaunch('1')], right: []}} activeLauncherSn="OP2" save={save}><Probe/></LaunchOpsProvider>
            </SessionIdentityProvider>
        );

        expect(totals[0]).toBe('1');
    });

    it('keeps a launch it recorded until it is given new lists', async () => {
        vi.mocked(postLaunchToDb).mockResolvedValue(makeLaunch('10'));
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
        const reply = deferred<Launch>();
        vi.mocked(postLaunchToDb).mockReturnValue(reply.promise);
        const {rerender} = renderWithProviders();
        let launching: Promise<void> = Promise.resolve();
        act(() => { launching = getOpsContext().executeLaunch('left'); });

        rerender(withLaunches({left: [makeLaunch('10')], right: []}));
        await act(async () => {
            reply.resolve(makeLaunch('10'));
            await launching;
        });

        expect(screen.getByTestId('left-total')).toHaveTextContent('1');
    });

    it('sends one request per drum while a launch on that drum is pending', async () => {
        const pending = deferred<Launch>();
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
            pending.resolve(makeLaunch('10'));
            await Promise.all(calls);
        });

        expect(screen.getByTestId('pending-left')).toHaveTextContent('false');
        expect(screen.getByTestId('left-total')).toHaveTextContent('1');
    });

    it('lets the other drum launch while one drum is pending', async () => {
        const leftPending = deferred<Launch>();
        vi.mocked(postLaunchToDb)
            .mockReturnValueOnce(leftPending.promise)
            .mockResolvedValueOnce(makeLaunch('11'));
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
            leftPending.resolve(makeLaunch('10'));
            await leftCall;
        });
    });

    it('accepts a new launch on a drum after its previous launch failed', async () => {
        vi.mocked(postLaunchToDb)
            .mockRejectedValueOnce(new Error('Network down'))
            .mockResolvedValueOnce(makeLaunch('12'));
        renderWithProviders();

        await act(async () => {
            await getOpsContext().executeLaunch('left');
        });
        expect(screen.getByTestId('pending-left')).toHaveTextContent('false');

        await act(async () => {
            await getOpsContext().executeLaunch('left');
        });

        expect(postLaunchToDb).toHaveBeenCalledTimes(2);
        expect(screen.getByTestId('left-total')).toHaveTextContent('1');
    });
});
