import { expect, test } from 'vitest';
import { licenceFamily, normalise, parseTitle } from '../../../scripts/human-audio.mjs';

test('only CC0, CC BY and CC BY-SA licences are accepted', () => {
  expect(licenceFamily('CC0')).toBe('CC0');
  expect(licenceFamily('CC BY 4.0')).toBe('CC BY');
  expect(licenceFamily('CC BY 2.0 FR')).toBe('CC BY');
  expect(licenceFamily('CC BY-SA 4.0')).toBe('CC BY-SA');
  for (const no of ['CC BY-NC 4.0', 'CC BY-ND 3.0', 'CC BY-NC-SA 4.0', 'GFDL', 'Public domain', '', undefined]) expect(licenceFamily(no)).toBeUndefined();
});

test('texts match ignoring case and end punctuation only', () => {
  expect(normalise('Water')).toBe(normalise('water'));
  expect(normalise('你好！')).toBe(normalise('你好'));
  expect(normalise('Good morning.')).toBe('good morning');
  expect(normalise('good morning')).not.toBe(normalise('good evening'));
});

test('parses a Lingua Libre file name into speaker and recorded text', () => {
  expect(parseTitle('File:LL-Q9192 (cmn)-Luilui6666-水.wav', 'cmn')).toEqual({ speaker: 'Luilui6666', text: '水' });
  expect(parseTitle('File:LL-Q1860 (eng)-Speaker-good morning.wav', 'eng')).toEqual({ speaker: 'Speaker', text: 'good morning' });
  expect(parseTitle('File:LL-Q1860 (eng)-Speaker-water.wav', 'cmn')).toBeUndefined();
  expect(parseTitle('File:Something else.ogg', 'eng')).toBeUndefined();
});
