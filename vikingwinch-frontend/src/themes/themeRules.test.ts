import {describe, expect, it} from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const srcDir = path.resolve(process.cwd(), 'src');

const sourceFiles = fs.readdirSync(srcDir, {recursive: true, encoding: 'utf8'})
    .filter(file => /\.(css|tsx?)$/.test(file) && !/\.test\.tsx?$/.test(file));

/** Every line of the given files that matches, as `file:line: text`. */
const linesMatching = (files: string[], pattern: RegExp): string[] =>
    files.flatMap(file => fs.readFileSync(path.join(srcDir, file), 'utf8')
        .split('\n')
        .flatMap((line, i) => pattern.test(line) ? [`${file}:${i + 1}: ${line.trim()}`] : []));

describe('Theme rules', () => {
    it('never blurs what is behind an element, which phones redraw on every frame', () => {
        expect(linesMatching(sourceFiles, /backdrop-?filter/i)).toEqual([]);
    });
});
