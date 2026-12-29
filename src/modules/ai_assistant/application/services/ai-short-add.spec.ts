import { readShortAdd } from './ai-short-add';

describe('readShortAdd', () => {
  const full = 'thêm to-do gửi hóa đơn vào trang chuẩn bị báo cáo tháng';
  const title = 'chuan bi bao cao thang';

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
      title: name,
    });
  });

  it('leaves the title for the caller to check', () => {
    expect(readShortAdd('thêm đường vào cà phê')?.title).toBe('ca phe');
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
