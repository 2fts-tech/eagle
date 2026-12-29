// @vitest-environment node
// Fills in the real template, which ExcelJS cannot read under jsdom.
import {readFile} from 'node:fs/promises';
import ExcelJS from 'exceljs';
import {saveAs} from 'file-saver';
import {beforeEach, expect, it, vi} from 'vitest';
import {exportLog} from './exportLog.ts';
import {getExport} from '../../features/winch-ops/api/winchClient.ts';
import {makeRemark} from '../../test/today';
import type {ExportLaunch, ExportRepair, WinchExport} from '../../features/winch-ops/types';

vi.mock('../../features/winch-ops/api/winchClient.ts', () => ({getExport: vi.fn()}));
vi.mock('file-saver', () => ({saveAs: vi.fn()}));

const PEOPLE: Record<string, string> = {'OFF-1': 'Ann Ash', 'OFF-2': 'Bob Birch', 'CDT-3': 'Cat Cole'};
// The API gives someone who has left the squadron their service number as a name.
const person = (service_no: string) => ({service_no, name: PEOPLE[service_no] ?? service_no});

const EMPTY_DAY: WinchExport = {
    squadron_id: '621 VGS', winch: {id: 7, registration: 'G-WNC7'}, day: '2026-06-06',
    brought_forward: {left: 3156, right: 3142}, inspection_hours: null, finish_hours: null,
    inspected_by: null, cable_checked_by: null, sign_ons: [], launches: {left: [], right: []}, remarks: [],
};

const signOn = (operator: string, time: string, trainee?: string) => ({
    operator: person(operator), trainee: trainee ? person(trainee) : null, signed_on_at: `2026-06-06T${time}Z`,
});

/** A launch, whose ID is its number unless another is given. */
const launch = (number: number | null, driver: string, repairs: ExportRepair[] = [], more: Partial<ExportLaunch> = {}): ExportLaunch => ({
    id: String(number), number, is_burn: number === null, launched_at: '2026-06-06T09:00:00Z', driver: person(driver),
    repairs, ...more,
});

const remark = (launch_id: string | null, text: string, time = '09:00:00') =>
    makeRemark(text, {launch_id, text, added_at: `2026-06-06T${time}Z`});

const repair = (text: string, worker: string, supervisor: string): ExportRepair => ({
    text, worker: person(worker), supervisor: person(supervisor),
});

const range = (length: number, first: number) => Array.from({length}, (_, i) => first + i);

/** Export the day and read back every sheet of the saved workbook. */
const exportSheets = async (day: Partial<WinchExport>) => {
    vi.mocked(getExport).mockResolvedValue({...EMPTY_DAY, ...day});
    await exportLog(7, '2026-06-06');
    expect(getExport).toHaveBeenCalledExactlyOnceWith(7, '2026-06-06');
    const [blob, name] = vi.mocked(saveAs).mock.calls[0];
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await (blob as Blob).arrayBuffer());
    const cells = (sheet: number, addresses: string[]) =>
        Object.fromEntries(addresses.map(address => [address, workbook.worksheets[sheet].getCell(address).value]));
    const row = (sheet: number, number: number) =>
        ['D', 'E', 'G', 'H', 'K', 'L', 'M'].map(column => workbook.worksheets[sheet].getCell(`${column}${number}`).value);
    return {name, cells, row, sheet: workbook.worksheets[0], sheets: workbook.worksheets};
};

beforeEach(async () => {
    vi.clearAllMocks();
    const template = await readFile('src/assets/winch_log.xltx');
    vi.stubGlobal('fetch', vi.fn(async () => new Response(template)));
});

it('fills in the header, the signatures and the first five sign-ons', async () => {
    const {name, cells} = await exportSheets({
        inspection_hours: 315.6, finish_hours: 320.1, inspected_by: person('OFF-1'), cable_checked_by: person('OFF-2'),
        sign_ons: [
            signOn('OFF-1', '08:10:00', 'CDT-3'),
            signOn('OFF-2', '09:00:00'),
            signOn('GONE-9', '10:00:00', 'GONE-8'),
            signOn('OFF-1', '11:00:00'),
            signOn('OFF-2', '23:30:00'),
            signOn('OFF-1', '23:45:00'),
        ],
    });

    expect(name).toBe('winch_log_2026-06-06.xlsx');
    expect(cells(0, ['F2', 'E4', 'E5', 'E6', 'I6', 'I7', 'D9', 'E9', 'K2', 'L8'])).toEqual({
        F2: '621 VGS', E4: 7, E5: 'G-WNC7', E6: '06/06/2026', I6: 315.6, I7: 320.1, D9: 3156, E9: 3142, K2: 1, L8: 6298,
    });
    expect(cells(0, ['D12', 'F12', 'H12', 'J12'])).toEqual({
        D12: 'Ann Ash', F12: 'Ann Ash', H12: 'Bob Birch', J12: 'Bob Birch',
    });
    expect(range(5, 31).map(row => Object.values(cells(0, [`F${row}`, `I${row}`, `K${row}`])))).toEqual([
        ['Ann Ash\nVS Cat Cole', '09:10', 'Ann Ash'],
        ['Bob Birch', '10:00', 'Bob Birch'],
        ['GONE-9\nVS GONE-8', '11:00', 'GONE-9'],
        ['Ann Ash', '12:00', 'Ann Ash'],
        ['Bob Birch', '00:30', 'Bob Birch'],
    ]);
    expect(cells(0, ['F36'])).not.toEqual({F36: 'Ann Ash'});
});

it('gives a sign-on with a trainee the room to show both names', async () => {
    const {sheet} = await exportSheets({sign_ons: [signOn('OFF-1', '08:10:00', 'CDT-3'), signOn('OFF-2', '09:00:00')]});

    expect(sheet.getCell('F31').alignment?.wrapText).toBe(true);
    expect(sheet.getCell('G31').master.address).toBe('F31');
    expect(sheet.getRow(31).height).toBeCloseTo(3 * 12.8);
    expect(sheet.getRow(32).height).toBe(12.8);
});

it('prints every sheet on one page, as the template does', async () => {
    const {sheets} = await exportSheets({});

    expect(sheets.map(sheet => sheet.pageSetup.fitToPage)).toEqual(sheets.map(() => true));
});

it('leaves the day cells empty when nothing was recorded', async () => {
    const {cells, row} = await exportSheets({brought_forward: {left: null, right: null}});

    expect(cells(0, ['I6', 'I7', 'D9', 'E9', 'L8', 'F31'])).toEqual({I6: '', I7: '', D9: '', E9: '', L8: 0, F31: null});
    expect(row(0, 14)).toEqual([null, null, null, null, null, null, null]);
});

it('writes one row for each pair of launches', async () => {
    const {row, cells} = await exportSheets({launches: {left: [
        launch(3157, 'OFF-1'),
        launch(null, 'OFF-1', [], {id: 'burn'}),
        launch(3158, 'GONE-9', [repair('rope', 'CDT-3', 'OFF-2')]),
        launch(3159, 'OFF-1'),
        launch(3160, 'OFF-1', [repair('shackle', 'GONE-9', 'OFF-1')]),
    ], right: [
        launch(3143, 'OFF-2'),
        launch(3144, 'OFF-1', [repair('weak link', 'OFF-1', 'OFF-2')]),
    ]}, remarks: [
        remark('3143', 'windy'), remark('burn', 'cable snagged'), remark('3159', 'late release'), remark('3159', 'slow'),
    ]});

    expect(range(6, 14).map(number => row(0, number))).toEqual([
        [3157, 3143, 'AA / BB', 'D2: windy', null, null, 'AA / BB'],
        [3157, 3144, 'AA', 'D1: cable snagged | D2: Repair: weak link', 'Ann Ash', 'Bob Birch', 'AA'],
        [3158, 3144, 'G', 'D1: Repair: rope', 'Cat Cole', 'Bob Birch', 'G / CC'],
        [3159, 3144, 'AA', 'D1: late release | slow', null, null, null],
        [3160, 3144, 'AA', 'D1: Repair: shackle', 'GONE-9', 'Ann Ash', 'G'],
        [null, null, null, null, null, null, null],
    ]);
    expect(cells(0, ['L8', 'K2'])).toEqual({L8: 6304, K2: 1});
});

it('carries 40 launches over three sheets', async () => {
    const left = range(40, 3157).map(number => launch(number, 'OFF-1'));
    const right = range(18, 3143).map(number => launch(number, 'OFF-2'));

    const {row, cells} = await exportSheets({launches: {left, right}});

    expect([0, 1, 2].map(sheet => cells(sheet, ['K2']).K2)).toEqual([3, 3, 3]);
    expect(row(0, 28).slice(0, 3)).toEqual([3171, 3157, 'AA / BB']);
    expect(cells(1, ['D3', 'E3'])).toEqual({D3: 3171, E3: 3157});
    expect(row(1, 8).slice(0, 3)).toEqual([3172, 3158, 'AA / BB']);
    expect(row(1, 11).slice(0, 3)).toEqual([3175, 3160, 'AA']);
    expect(row(1, 27).slice(0, 3)).toEqual([3191, 3160, 'AA']);
    expect(cells(2, ['D3', 'E3'])).toEqual({D3: 3191, E3: 3160});
    expect(row(2, 8).slice(0, 3)).toEqual([3192, 3160, 'AA']);
    expect(row(2, 12).slice(0, 3)).toEqual([3196, 3160, 'AA']);
    expect(row(2, 13).slice(0, 3)).toEqual([null, null, null]);
    expect(cells(0, ['L8'])).toEqual({L8: 6356});
});

it('puts the remarks and repairs of one launch in their own columns', async () => {
    const {row} = await exportSheets({launches: {left: [
        launch(3157, 'OFF-1', [repair('rope', 'CDT-3', 'OFF-2'), repair('shackle', 'OFF-2', 'OFF-1')]),
    ], right: [
        launch(3143, 'OFF-1', [repair('weak link', 'CDT-3', 'OFF-1')]),
    ]}, remarks: [remark('3157', 'late release'), remark('3157', 'Repair: mine'), remark('3143', 'windy')]});

    expect(row(0, 14)).toEqual([
        3157, 3143, 'AA',
        'D1: Repair: rope | D1: Repair: shackle | D1: late release | Repair: mine | D2: Repair: weak link | D2: windy',
        'Cat Cole | Bob Birch | Cat Cole', 'Bob Birch / Ann Ash / Ann Ash', 'AA / CC / BB',
    ]);
});

it('puts a remark with no launch on the row of the launch just before it, on either drum', async () => {
    const at = (time: string) => ({launched_at: `2026-06-06T${time}Z`});
    const {row} = await exportSheets({launches: {left: [
        launch(3157, 'OFF-1', [], at('09:00:00')),
        launch(3158, 'OFF-1', [], at('09:20:00.500000')),
        launch(3159, 'OFF-1', [], at('09:40:00')),
    ], right: [
        launch(3143, 'OFF-1', [], at('09:10:00')),
        launch(3144, 'OFF-1', [], at('09:50:00')),
    ]}, remarks: [
        remark(null, 'before the first', '08:30:00'),
        remark(null, 'after 3143', '09:15:00'),
        remark(null, 'after 3158', '09:20:00.600000'),
        remark('3158', 'late release', '09:45:00'),
        remark(null, 'after 3159', '09:49:59.999999'),
        remark(null, 'after 3144', '15:00:00'),
    ]});

    expect(range(4, 14).map(number => row(0, number)[3])).toEqual([
        'General: before the first | after 3143',
        'D1: late release | General: after 3158 | after 3144',
        'General: after 3159',
        null,
    ]);
});

it('puts every remark on the first row of a day with no launches', async () => {
    const {row} = await exportSheets({remarks: [remark(null, 'too windy'), remark('not-in-the-log', 'went home')]});

    expect(row(0, 14)).toEqual([null, null, null, 'General: too windy | went home', null, null, null]);
});

it('follows a launch onto the second sheet', async () => {
    const left = range(17, 3157).map((number, i) => launch(number, 'OFF-1', [], {launched_at: `2026-06-06T09:${10 + i}:00Z`}));

    const {row} = await exportSheets({launches: {left, right: []}, remarks: [remark(null, 'smoky', '09:25:30'), remark('3173', 'slow')]});

    expect([row(1, 8)[3], row(1, 9)[3]]).toEqual(['General: smoky', 'D1: slow']);
});

it('says the export failed when the day or the template cannot be loaded', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const message = 'Log export failed. Please check your connection and try again.';

    vi.mocked(getExport).mockRejectedValueOnce(new Error('offline'));
    await expect(exportLog(7, '2026-06-06')).rejects.toThrow(message);

    vi.mocked(getExport).mockResolvedValueOnce(EMPTY_DAY);
    vi.mocked(fetch).mockRejectedValueOnce(new Error('offline'));
    await expect(exportLog(7, '2026-06-06')).rejects.toThrow(message);

    expect(saveAs).not.toHaveBeenCalled();
    expect(consoleError).toHaveBeenCalledTimes(2);
    consoleError.mockRestore();
});
