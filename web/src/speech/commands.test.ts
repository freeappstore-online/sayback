import { expect, test } from 'vitest';
import { commandWords, matchCommand, recognitionLangs } from './commands';

test.each([
  ['next', 'next'], ['Next!', 'next'], ['next one', 'next'], ['again', 'repeat'], ['Repeat', 'repeat'],
  ['back', 'back'], ['previous', 'back'], ['stop', 'stop'], ['please stop now', 'stop'],
] as const)('English "%s" is %s', (heard, command) => {
  expect(matchCommand(heard, 'en')).toBe(command);
});

test.each([
  ['下一个', 'next'], ['再来', 'repeat'], ['再来一次', 'repeat'], ['上一个', 'back'], ['停', 'stop'], ['停 止', 'stop'],
] as const)('Mandarin "%s" is %s', (heard, command) => {
  expect(matchCommand(heard, 'zh')).toBe(command);
});

test('words inside other words and unrelated speech are not commands', () => {
  for (const heard of ['nextdoor', 'backpack', 'unstoppable', 'hello there', '', '你好']) expect(matchCommand(heard, 'both')).toBeNull();
});

test('only the chosen languages count', () => {
  expect(matchCommand('next', 'zh')).toBeNull();
  expect(matchCommand('下一个', 'en')).toBeNull();
  expect(matchCommand('next', 'both')).toBe('next');
  expect(matchCommand('下一个', 'both')).toBe('next');
});

test('the command said first wins', () => {
  expect(matchCommand('stop, no, next', 'en')).toBe('stop');
  expect(matchCommand('next then stop', 'en')).toBe('next');
});

test.each([
  ['a a a a a a stop 再 来', 'stop'],
  ['a a a a a a next 上 一 个', 'next'],
  ['a a a a a a 再 \t来 stop', 'repeat'],
  ['下 \n一\t个 stop', 'next'],
  ['nextdoor 再 来', 'repeat'],
] as const)('mixed-language commands keep their spoken order in "%s"', (heard, command) => {
  expect(matchCommand(heard, 'both')).toBe(command);
});

test('words to show and languages to listen in follow the setting', () => {
  expect(commandWords('en')).toEqual(['next', 'again', 'back', 'stop']);
  expect(commandWords('zh')).toEqual(['下一个', '再来', '上一个', '停']);
  expect(commandWords('both')).toHaveLength(8);
  expect(recognitionLangs('both')).toEqual(['en-US', 'zh-CN']);
});
