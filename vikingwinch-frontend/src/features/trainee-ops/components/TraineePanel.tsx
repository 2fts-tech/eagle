import {useState} from 'react';
import {Alert, Button, Stack} from '@mui/material';
import {PopUp} from '../../../core/components/PopUp';
import {TraineeForm} from '../../../core/components/TraineeForm';
import {tabButtonSx} from '../../../themes/styles.ts';
import {ActiveDriverToggle} from './ActiveDriverToggle';

interface TraineePanelProps {
    operatorSn: string;
    operatorName: string;
    traineeSn: string | null;
    activeDriverSn: string;
    setActiveDriver: (sn: string) => void;
    isSaving: boolean;
    /** Why the last thing sent from this screen was not saved, which may be a launch. */
    error: string | null;
    /** Signs the operator on again with this trainee, or alone. Resolves to whether it was saved. */
    onChangeTrainee: (traineeSn: string | null) => Promise<boolean>;
}

export const TraineePanel = ({
    operatorSn, operatorName, traineeSn, activeDriverSn, setActiveDriver, isSaving, error, onChangeTrainee,
}: TraineePanelProps) => {
    const [isOpen, setIsOpen] = useState(false);
    const [hasSubmitted, setHasSubmitted] = useState(false);

    const changeTrainee = (newTraineeSn: string | null) => {
        setHasSubmitted(true);
        return onChangeTrainee(newTraineeSn);
    };

    const handleOpen = () => {
        setIsOpen(true);
        // A change that is still being saved can yet be refused.
        if (!isSaving) setHasSubmitted(false);
    };

    return (
        <>
            <Button fullWidth aria-haspopup="dialog" onClick={handleOpen} sx={tabButtonSx}>
                Trainee
            </Button>

            <PopUp open={isOpen} onClose={() => setIsOpen(false)} title="Trainee">
                {/* Room for the text box's label, which the pop-up would cut off. */}
                <Stack spacing={3} sx={{pt: 1}}>
                    {hasSubmitted && error && <Alert severity="error">{error}</Alert>}
                    <ActiveDriverToggle
                        operatorSn={operatorSn}
                        operatorName={operatorName}
                        traineeSn={traineeSn}
                        value={activeDriverSn}
                        onChange={setActiveDriver}
                    />
                    <TraineeForm
                        key={traineeSn} // starts again with each trainee
                        operatorSn={operatorSn}
                        traineeSn={traineeSn}
                        submitLabel={traineeSn ? 'Change trainee' : 'Add trainee'}
                        isSaving={isSaving}
                        onCheck={() => setHasSubmitted(false)}
                        onSubmit={changeTrainee}
                    />
                    {traineeSn && (
                        <Button fullWidth disabled={isSaving} onClick={() => void changeTrainee(null)} sx={tabButtonSx}>
                            Remove trainee
                        </Button>
                    )}
                </Stack>
            </PopUp>
        </>
    );
};
