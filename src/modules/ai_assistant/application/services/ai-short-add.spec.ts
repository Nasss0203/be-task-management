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

  it.each([
    ['mua sữa vào đi chợ', 'mua sữa', true],
    ['mua sữa vào trang đi chợ', 'mua sữa', false],
    ['mình cần mua sữa vô đi chợ nha', 'mua sữa', true],
    ['nhớ mua sữa, mua trứng vào đi chợ', 'mua sữa, mua trứng', true],
    ['note mua sữa vào đi chợ', 'mua sữa', false],
    ['ghi lại giúp mình mua sữa vào đi chợ', 'mua sữa', false],
  ])('%s needs no "thêm"', (instruction, todo, exactTitleOnly) => {
    expect(readShortAdd(instruction)).toMatchObject({
      sentence: `thêm to-do ${todo} vào trang đi chợ`,
      target: 'đi chợ',
      exactTitleOnly,
    });
  });

  it('reads "note lại vụ …" as one to-do', () => {
    expect(
      readShortAdd('note lại vụ gọi thợ vào trang nhà cửa giúp mình'),
    ).toMatchObject({
      sentence: 'thêm việc gọi thợ vào trang nhà cửa',
      target: 'nhà cửa',
    });
  });

  it.each([
    'đầu tư vào công nghệ',
    'ứng dụng AI vào học tập',
    'học gì để vào đại học thế nào',
    'mua sữa vào đi chợ?',
    'đặt tên vào trang Sub man',
    'đặt bảng Chi phí vào trang Sub man',
    'sửa Gọi khách vào trang Sub man',
    'chuyển Gọi khách vào trang Sub man',
    'dịch đoạn này vào trang Sub man',
    'bỏ Gọi khách vào trang Sub man',
    'gửi biên bản cho cả nhóm, ghi vào trang Sub man',
    'ghi chú mua sữa vào trang Sub man',
    'ghi việc mua sữa vào phần Đi chợ',
    'ghi mua sữa vào phần Đi chợ ở trang Sub man',
    'ghi giúp mình đoạn khách muốn xem bản demo vào đầu tháng sau',
    'mua trà, cắt tóc, ba việc này cho vào trang mới tên Thực đơn',
    'hẹn nha sĩ, nhớ đưa vào trang Sub man',
  ])('%s is not read as an added to-do', (instruction) => {
    expect(readShortAdd(instruction)).toBeNull();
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
