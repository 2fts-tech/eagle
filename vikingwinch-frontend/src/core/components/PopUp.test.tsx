import {act, fireEvent, render, screen} from '@testing-library/react';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {PopUp} from './PopUp';

const onClose = vi.fn();
const popUp = (open: boolean) => <PopUp open={open} onClose={onClose} title="Remarks"><textarea aria-label="Text"/></PopUp>;

describe('PopUp', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        onClose.mockClear();
    });

    it('is named by its title', () => {
        render(popUp(true));

        expect(screen.getByRole('dialog', {name: 'Remarks'})).toBeVisible();
    });

    it('cannot be seen or reached while closed', () => {
        render(popUp(false));

        expect(screen.getByLabelText('Text')).not.toBeVisible();
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    const tapOutside = () => {
        const outside = screen.getByRole('dialog').parentElement!;
        fireEvent.mouseDown(outside);
        fireEvent.click(outside);
    };

    it.each([
        ['the close button', () => fireEvent.click(screen.getByRole('button', {name: 'Close'}))],
        ['Escape', () => fireEvent.keyDown(screen.getByRole('dialog'), {key: 'Escape'})],
        ['a tap outside', tapOutside],
    ])('is closed by %s', (_, close) => {
        render(popUp(true));

        close();

        expect(onClose).toHaveBeenCalledOnce();
    });

    it('keeps what was typed when it is closed and opened again', () => {
        const {rerender} = render(popUp(true));
        fireEvent.change(screen.getByLabelText('Text'), {target: {value: 'PLF'}});

        rerender(popUp(false));
        rerender(popUp(true));

        expect(screen.getByLabelText('Text')).toHaveValue('PLF');
    });

    describe('on a phone', () => {
        /** jsdom has no visual viewport, which is the part of the page the user can see. */
        const stubViewport = (values: { offsetTop: number; height: number; scale: number }) => {
            const viewport = Object.assign(new EventTarget(), values);
            vi.stubGlobal('visualViewport', viewport);
            return (event: 'resize' | 'scroll', changes: Partial<typeof values>) => act(() => {
                Object.assign(viewport, changes);
                viewport.dispatchEvent(new Event(event));
            });
        };
        const root = () => screen.getByRole('dialog').closest('.MuiDialog-root');

        it('stays in the space above the keyboard', () => {
            const change = stubViewport({offsetTop: 0, height: 800, scale: 1});
            render(popUp(true));

            change('resize', {height: 450});
            expect(root()).toHaveStyle({top: '0px', height: '450px'});

            // The phone moves the page up to show the field that is being typed in.
            change('scroll', {offsetTop: 40});
            expect(root()).toHaveStyle({top: '40px', height: '450px'});

            change('resize', {offsetTop: 0, height: 800});
            expect(root()).toHaveStyle({top: '0px', height: '800px'});
        });

        it('fits when it opens with the keyboard already up', () => {
            stubViewport({offsetTop: 0, height: 450, scale: 1});

            render(popUp(true));

            expect(root()).toHaveStyle({height: '450px'});
        });

        it('does not shrink when the user zooms in', () => {
            const change = stubViewport({offsetTop: 0, height: 800, scale: 1});
            render(popUp(true));

            change('resize', {offsetTop: 200, height: 400, scale: 2});

            expect(root()).not.toHaveStyle({height: '400px'});
        });
    });
});
