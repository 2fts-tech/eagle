import {describe, expect, it} from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {mocha} from './catppuccin';
import {primerLight} from './primer';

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

    it('takes every colour in the code from the two palettes', () => {
        const palettes = ['catppuccin.ts', 'primer.ts'].map(file => path.join('themes', file));
        const files = sourceFiles.filter(file => /\.tsx?$/.test(file) && !palettes.includes(file));
        expect(linesMatching(files, /#[\da-f]{3,8}\b|\b(rgb|hsl)a?\(|['"](white|black)['"]/i)).toEqual([]);
    });

    it('uses only colours from the two palettes in the stylesheets', () => {
        const palette = [...Object.values(mocha), ...Object.values(primerLight)].map(hex => hex.slice(1)).join('|');
        const stylesheets = sourceFiles.filter(file => file.endsWith('.css'));
        expect(linesMatching(stylesheets, new RegExp(`#(?!(${palette})\\b)[\\da-f]{3,8}\\b|\\b(rgb|hsl)a?\\(`, 'i'))).toEqual([]);
    });

    it('names no palette outside the theme, so every colour changes with it', () => {
        const files = sourceFiles.filter(file => path.dirname(file) !== 'themes');
        expect(linesMatching(files, /\b(mocha|primerLight)\b/)).toEqual([]);
    });

    it('looks the same whether the device is in light or dark mode', () => {
        expect(linesMatching(sourceFiles, /prefers-color-scheme/)).toEqual([]);
    });
});
