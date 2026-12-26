import React from 'react';
import {FormControl, MenuItem, Select, type SelectChangeEvent} from '@mui/material';
import type {Person} from '../../../core/types';
import {darkMenuStyles, darkSelectStyles} from "../../../themes/styles.ts";

export interface TraineeSelectProps {
    value: string;
    onChange: (value: string) => void;
    crew: Person[];
    operatorSn: string | null | undefined;
    disabled?: boolean;
}

export const TraineeSelect: React.FC<TraineeSelectProps> = ({
    value,
    onChange,
    crew,
    operatorSn,
    disabled = false,
}) => {
    return (
        <FormControl fullWidth size="small">
            <Select
                value={value}
                onChange={(e: SelectChangeEvent<string>) => onChange(e.target.value)}
                displayEmpty
                disabled={disabled}
                sx={darkSelectStyles}
                MenuProps={darkMenuStyles}
            >
                <MenuItem value="">— None —</MenuItem>
                {crew
                    .filter(op => op.service_no !== operatorSn)
                    .map(op => (
                        <MenuItem key={op.service_no} value={op.service_no}>
                            {op.name}
                        </MenuItem>
                    ))
                }
            </Select>
        </FormControl>
    );
};
