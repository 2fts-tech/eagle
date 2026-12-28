import {type ReactNode, useEffect, useState} from 'react';
import {Box, Dialog, DialogContent, DialogTitle, IconButton} from '@mui/material';
import type {SxProps, Theme} from '@mui/material/styles';
import CloseIcon from '@mui/icons-material/Close';
import {cardSurfaceSx} from '../../themes/styles';

/**
 * The part of the page that a phone's keyboard leaves in view. The keyboard covers the page
 * instead of shrinking it, so a pop-up would end up half behind it.
 */
const useAreaAboveKeyboard = (watching: boolean) => {
    const [area, setArea] = useState<{ top: number; height: number }>();

    useEffect(() => {
        const viewport = window.visualViewport;
        if (!watching || !viewport) return;
        // Zooming in also shrinks what is in view, but then the user is moving around the pop-up.
        const measure = () => setArea(viewport.scale === 1 ? {top: viewport.offsetTop, height: viewport.height} : undefined);
        measure();
        viewport.addEventListener('resize', measure);
        viewport.addEventListener('scroll', measure);
        return () => {
            viewport.removeEventListener('resize', measure);
            viewport.removeEventListener('scroll', measure);
        };
    }, [watching]);

    return area;
};

interface PopUpProps {
    open: boolean;
    onClose: () => void;
    title: string;
    children: ReactNode;
}

/** A box in the middle of the screen. What was typed in it is kept while it is closed. */
export const PopUp = ({open, onClose, title, children}: PopUpProps) => (
    <Dialog
        open={open}
        onClose={onClose}
        fullWidth
        keepMounted
        style={useAreaAboveKeyboard(open)}
        slotProps={{
            paper: {
                // Small margins, as a phone held sideways has little height left above its keyboard.
                sx: [cardSurfaceSx, {
                    m: 1.5,
                    width: 'calc(100% - 24px)',
                    maxHeight: 'calc(100% - 24px)',
                }] as SxProps<Theme>,
            },
        }}
    >
        <Box sx={{display: 'flex', alignItems: 'center', gap: 1, pl: 3, pr: 1.5, pt: 1.5}}>
            <DialogTitle variant="h3" sx={{flex: 1, p: 0, fontSize: '24px', textAlign: 'left'}}>{title}</DialogTitle>
            <IconButton onClick={onClose} aria-label="Close" sx={{width: 44, height: 44, color: 'text.secondary'}}>
                <CloseIcon/>
            </IconButton>
        </Box>
        <DialogContent>{children}</DialogContent>
    </Dialog>
);
