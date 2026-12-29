import {
  addSuggestedTodosSentence,
  asksForSuggestedTodos,
  asksToAddSuggestedTodos,
} from './ai-page-suggestion';

describe('page suggestions', () => {
  it.each([
    'nếu thêm các nhiệm vụ thì thêm gì',
    'nên thêm gì',
    'nên thêm việc gì vào trang này nữa?',
    'gợi ý thêm việc đi',
    'what should I add?',
  ])('%s asks for suggestions', (instruction) => {
    expect(asksForSuggestedTodos(instruction)).toBe(true);
    expect(asksToAddSuggestedTodos(instruction)).toBe(false);
  });

  it.each([
    'thêm vào giúp tôi đi',
    'thêm hết đi',
    'thêm các việc đó vào trang',
    'add them all',
  ])('%s adds the suggestions', (instruction) => {
    expect(asksToAddSuggestedTodos(instruction)).toBe(true);
    expect(asksForSuggestedTodos(instruction)).toBe(false);
  });

  it.each([
    'thêm',
    'thêm việc',
    'thêm to-do gọi khách',
    'thêm 2 việc nữa',
    'còn việc nào chưa xong?',
    'React là gì?',
  ])('%s is neither', (instruction) => {
    expect(asksForSuggestedTodos(instruction)).toBe(false);
    expect(asksToAddSuggestedTodos(instruction)).toBe(false);
  });

  it.each([
    ['Ngành marketing', 'trang "Ngành marketing"'],
    ['Trang "A"', 'trang này'],
    [null, 'trang này'],
  ])('quotes every to-do for the Page %s', (title, page) => {
    expect(
      addSuggestedTodosSentence(['Khảo sát, đo lường', 'Viết bài'], title),
    ).toBe(`thêm checklist gồm "Khảo sát, đo lường", "Viết bài" vào ${page}`);
  });
});
