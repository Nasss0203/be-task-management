import { readShortAdd } from './ai-short-add';

describe('readShortAdd', () => {
  const full = 'thêm to-do gửi hóa đơn vào trang chuẩn bị báo cáo tháng';
  const title = 'chuẩn bị báo cáo tháng';

  it.each([
    ['thêm gửi hóa đơn vào chuẩn bị báo cáo tháng', title],
    ['thêm gửi hóa đơn vào trang  chuẩn bị báo cáo tháng', null],
    ['thêm checkbox gửi hóa đơn vào chuẩn bị báo cáo tháng', title],
    ['thêm ô tích gửi hóa đơn vào chuẩn bị báo cáo tháng', title],
    ['thêm block gửi hóa đơn vào chuẩn bị báo cáo tháng', title],
    ['bạn giúp mình thêm gửi hóa đơn vào chuẩn bị báo cáo tháng nhé', title],
  ])('%s names one to-do', (instruction, name) => {
    expect(readShortAdd(instruction)).toMatchObject({
      sentence: full,
      target: name,
    });
  });

  it.each([
    ['thêm giùm mình việc gửi hóa đơn vào Sub man nha', 'việc'],
    ['thêm giúp mình gửi hóa đơn vào Sub man', 'to-do'],
    ['thêm hộ mình cái việc gửi hóa đơn vào Sub man', 'việc'],
    ['thêm cho mình gửi hóa đơn vào Sub man', 'to-do'],
    ['thêm vụ gửi hóa đơn vô Sub man', 'việc'],
    ['ê thêm giúp mình vụ gửi hóa đơn vô cái trang Sub man nha', 'việc'],
  ])('%s keeps helper words out of the name', (instruction, kind) => {
    expect(readShortAdd(instruction)?.sentence).toBe(
      `thêm ${kind} gửi hóa đơn vào trang Sub man`,
    );
  });

  it.each([
    ['thêm hộ chiếu vào Du lịch', 'thêm to-do hộ chiếu vào trang Du lịch'],
    [
      'thêm giúp mẹ nấu cơm vào Việc nhà',
      'thêm to-do giúp mẹ nấu cơm vào trang Việc nhà',
    ],
    ['thêm vụ mùa vào Nông trại', 'thêm to-do vụ mùa vào trang Nông trại'],
  ])('%s keeps every word of the name', (instruction, sentence) => {
    expect(readShortAdd(instruction)?.sentence).toBe(sentence);
  });

  it('hands over a named Page of a reworded sentence, not "trang này"', () => {
    expect(readShortAdd('ê thêm mua bánh vô trang Sub man')?.target).toBe(
      'Sub man',
    );
    expect(readShortAdd('ê thêm mua bánh vô trang này')?.target).toBeNull();
  });

  it('leaves the title for the caller to check', () => {
    expect(readShortAdd('thêm đường vào cà phê')?.target).toBe('cà phê');
  });

  it.each([
    'thêm to-do gửi hóa đơn vào trang Sub man',
    'thêm ảnh bìa vào trang Sub man',
    'them anh bia vao trang Sub man',
    'thêm người dùng An vào trang Sub man',
    'thêm check list vào trang Sub man',
    'thêm sách Đắc nhân tâm vào bảng Sách',
    'thêm nó vào trang này',
    'thêm gì vào trang này',
    'thêm sữa rồi xoá Gọi khách vào trang Sub man',
    'thêm block heading Mục tiêu vào trang Sub man',
    'xoá gửi hóa đơn vào trang Sub man',
  ])('%s is left alone', (instruction) => {
    expect(readShortAdd(instruction)).toBeNull();
  });

  it('tells a marked word from its unmarked twin', () => {
    expect(
      readShortAdd('thêm anh Nam gọi lại vào trang Sub man')?.sentence,
    ).toBe('thêm to-do anh Nam gọi lại vào trang Sub man');
  });
});
