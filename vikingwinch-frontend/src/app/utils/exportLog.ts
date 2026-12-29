import ExcelJS from 'exceljs';
import {saveAs} from 'file-saver';
import winchLogTemplateUrl from '../../assets/winch_log.xltx?url';
import {ukTime} from '../../core/ukTime';
import {getExport} from '../../features/winch-ops/api/winchClient.ts';

const CELLS = {
    UNIT: 'F2',
    WINCH_ID: 'E4',
    REGISTRATION: 'E5',
    DATE: 'E6',
    DI_HOURS: 'I6',
    FINISH_HOURS: 'I7',
    TOTAL_LAUNCHES: 'L8',
    BF_LEFT: 'D9',
    BF_RIGHT: 'E9',
    OPERATOR_START_ROW: 31,
};
const MAX_SIGN_ONS = 5;
const TRAINEE_ROW_HEIGHT = 3 * 12.8; // a line for each name, and one more for a name too long for its own
const FIRST_SHEET_ROWS = 15;
const OTHER_SHEET_ROWS = 20;

const getInitials = (name: string) => name.split(' ').map(n => n[0]).join('').toUpperCase();

/** Fill in the winch log spreadsheet for one winch and day, and download it. */
export const exportLog = async (winchId: number, day: string): Promise<void> => {
    try {
        const [log, template] = await Promise.all([
            getExport(winchId, day),
            fetch(winchLogTemplateUrl).then(response => response.arrayBuffer()),
        ]);

        const workbook = new ExcelJS.Workbook();
        await workbook.xlsx.load(template);

        // The template asks for this too, but ExcelJS does not read it.
        for (const page of workbook.worksheets) page.pageSetup.fitToPage = true;

        const sheet = workbook.worksheets[0];

        sheet.getCell(CELLS.UNIT).value = log.squadron_id;
        sheet.getCell(CELLS.WINCH_ID).value = log.winch.id;
        sheet.getCell(CELLS.REGISTRATION).value = log.winch.registration;
        sheet.getCell(CELLS.DATE).value = log.day.split('-').reverse().join('/');
        sheet.getCell(CELLS.DI_HOURS).value = log.inspection_hours ?? '';
        sheet.getCell(CELLS.FINISH_HOURS).value = log.finish_hours ?? '';
        sheet.getCell(CELLS.BF_LEFT).value = log.brought_forward.left ?? '';
        sheet.getCell(CELLS.BF_RIGHT).value = log.brought_forward.right ?? '';

        if (log.inspected_by) {
            sheet.getCell('D12').value = log.inspected_by.name;
            sheet.getCell('F12').value = log.inspected_by.name;
        }
        if (log.cable_checked_by) {
            sheet.getCell('H12').value = log.cable_checked_by.name;
            sheet.getCell('J12').value = log.cable_checked_by.name;
        }

        const drums = [
            {column: 'D', label: 'D1', launches: log.launches.left, lastNumber: log.brought_forward.left ?? 0},
            {column: 'E', label: 'D2', launches: log.launches.right, lastNumber: log.brought_forward.right ?? 0},
        ];
        const seenDrivers = new Set<string>();

        // A remark with no launch goes on the row of the launch just before it, or on the first row.
        const inOrder = drums
            .flatMap(({launches}) => launches.map(({id, launched_at}, row) => ({id, row, time: Date.parse(launched_at)})))
            .sort((a, b) => a.time - b.time);
        const generalRemarks = log.remarks
            .filter(({launch_id}) => !inOrder.some(({id}) => id === launch_id))
            .map(({text, added_at}) => ({
                text, row: inOrder.findLast(({time}) => time <= Date.parse(added_at))?.row ?? 0,
            }));

        const maxLaunches = Math.max(FIRST_SHEET_ROWS, ...drums.map(drum => drum.launches.length));
        const totalSheets = Math.min(
            1 + Math.ceil((maxLaunches - FIRST_SHEET_ROWS) / OTHER_SHEET_ROWS),
            workbook.worksheets.length,
        );
        for (let s = 0; s < totalSheets; s++) {
            workbook.worksheets[s].getCell('K2').value = totalSheets;
        }

        const totalRows = Math.min(FIRST_SHEET_ROWS + (workbook.worksheets.length - 1) * OTHER_SHEET_ROWS, maxLaunches);

        for (let i = 0; i < totalRows; i++) {
            const onFirstSheet = i < FIRST_SHEET_ROWS;
            const rowOnSheet = onFirstSheet ? i : (i - FIRST_SHEET_ROWS) % OTHER_SHEET_ROWS;
            const currentSheet = workbook.worksheets[onFirstSheet ? 0 : 1 + Math.floor((i - FIRST_SHEET_ROWS) / OTHER_SHEET_ROWS)];
            const row = (onFirstSheet ? 14 : 8) + rowOnSheet;

            if (!onFirstSheet && rowOnSheet === 0) {
                for (const drum of drums) {
                    currentSheet.getCell(`${drum.column}3`).value = drum.lastNumber;
                }
            }

            const driverInitials = new Set<string>();
            const toolCheckInitials = new Set<string>();
            const remarks: string[] = [];
            const addRemarks = (label: string, texts: string[]) => {
                if (texts.length > 0) remarks.push(`${label}: ${texts.join(' | ')}`);
            };
            const workers: string[] = [];
            const supervisors: string[] = [];

            for (const drum of drums) {
                const launch = drum.launches[i];
                if (!launch) continue;

                drum.lastNumber = launch.number ?? drum.lastNumber;
                driverInitials.add(getInitials(launch.driver.name));
                if (!seenDrivers.has(launch.driver.service_no)) {
                    seenDrivers.add(launch.driver.service_no);
                    toolCheckInitials.add(getInitials(launch.driver.name));
                }
                for (const repair of launch.repairs) {
                    remarks.push(`${drum.label}: Repair: ${repair.text}`);
                    workers.push(repair.worker.name);
                    supervisors.push(repair.supervisor.name);
                    toolCheckInitials.add(getInitials(repair.worker.name));
                }
                addRemarks(drum.label, log.remarks.filter(({launch_id}) => launch_id === launch.id).map(({text}) => text));
            }
            addRemarks('General', generalRemarks.filter(({row}) => row === i).map(({text}) => text));

            // A burn, or a drum with no launch in this row, repeats the drum's last number.
            const rowHasLaunch = drums.some(drum => i < drum.launches.length);
            for (const drum of drums) {
                currentSheet.getCell(`${drum.column}${row}`).value = rowHasLaunch ? drum.lastNumber : null;
            }
            currentSheet.getCell(`G${row}`).value = [...driverInitials].join(' / ') || null;
            currentSheet.getCell(`H${row}`).value = remarks.join(' | ') || null;
            currentSheet.getCell(`K${row}`).value = workers.join(' | ') || null;
            currentSheet.getCell(`L${row}`).value = supervisors.join(' / ') || null;
            currentSheet.getCell(`M${row}`).value = [...toolCheckInitials].join(' / ') || null;
        }

        sheet.getCell(CELLS.TOTAL_LAUNCHES).value = drums[0].lastNumber + drums[1].lastNumber;

        log.sign_ons.slice(0, MAX_SIGN_ONS).forEach(({operator, trainee, signed_on_at}, i) => {
            const row = CELLS.OPERATOR_START_ROW + i;
            sheet.getCell(`F${row}`).value = trainee ? `${operator.name}\nVS ${trainee.name}` : operator.name;
            if (trainee) {
                // On one line, the trainee would be cut off by the next cell.
                sheet.mergeCells(`F${row}:G${row}`);
                sheet.getCell(`F${row}`).font = {name: 'Arial', size: 10}; // as the template's labels
                sheet.getCell(`F${row}`).alignment = {wrapText: true};
                sheet.getRow(row).height = TRAINEE_ROW_HEIGHT;
            }
            sheet.getCell(`I${row}`).value = ukTime.format(new Date(signed_on_at));
            sheet.getCell(`K${row}`).value = operator.name;
        });

        const buffer = await workbook.xlsx.writeBuffer();
        saveAs(new Blob([buffer]), `winch_log_${day}.xlsx`);
    } catch (error) {
        console.error('Failed to generate winch log spreadsheet:', error);
        throw new Error('Log export failed. Please check your connection and try again.');
    }
};
