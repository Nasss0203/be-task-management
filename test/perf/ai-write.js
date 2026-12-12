import { check, sleep } from 'k6';
import exec from 'k6/execution';
import http from 'k6/http';
import { Rate, Trend } from 'k6/metrics';

import { API, openSession, report } from './common.js';

const INSTRUCTIONS = {
  IMPROVE: 'Viết lại cho hay hơn',
  SHORTEN: 'Rút gọn',
  EXPAND: 'Viết dài hơn',
  SUMMARIZE: 'Tóm tắt',
  CONTINUE: 'Viết tiếp',
  TRANSLATE: 'Dịch sang tiếng Anh',
};
const ACTIONS = Object.keys(INSTRUCTIONS);
const TEXTS = [
  'Buổi họp tuần này nhóm thống nhất ba việc chính. Thứ nhất, phần đăng ký tài khoản cần xong trước thứ Tư để bộ phận kiểm thử có thời gian chạy lại toàn bộ kịch bản. Thứ hai, giao diện trang chủ sẽ đổi lại bố cục vì nhiều người dùng phản hồi khó tìm nút tạo trang. Thứ ba, mỗi thành viên cập nhật tiến độ vào bảng công việc trước năm giờ chiều hằng ngày.',
  'Khách hàng cho biết đơn hàng giao trễ hai ngày so với lịch đã hẹn. Nguyên nhân là kho miền Trung thiếu nhân sự sau đợt mưa lớn, nên hàng bị dồn lại ở khâu đóng gói. Chúng tôi đã điều thêm người từ kho phía Nam và dự kiến xử lý hết số đơn còn tồn trong tuần này. Khách hàng bị ảnh hưởng sẽ nhận mã giảm giá cho lần mua tiếp theo.',
  'Học nhóm giúp sinh viên hiểu bài nhanh hơn nếu cả nhóm chuẩn bị trước nội dung. Mỗi người nên đọc tài liệu ở nhà, ghi lại những chỗ chưa rõ, rồi đem ra thảo luận cùng nhau. Khi giải thích cho người khác, người học cũng nhận ra phần mình chưa nắm chắc. Nhóm không nên quá đông, vì khi đó một số thành viên sẽ ít có cơ hội phát biểu.',
  'Quán cà phê mở cửa từ bảy giờ sáng đến mười giờ tối. Buổi sáng khách chủ yếu là nhân viên văn phòng mua mang đi, còn buổi chiều có nhiều sinh viên ngồi lại học bài. Chủ quán muốn thêm ổ cắm điện ở tầng hai và giảm tiếng nhạc vào khung giờ chiều. Nếu doanh thu tăng trong ba tháng tới, quán sẽ tuyển thêm hai nhân viên làm bán thời gian.',
  'Dự án trồng cây của phường bắt đầu từ đầu năm và đến nay đã có hơn ba trăm cây xanh được trồng dọc bờ kênh. Người dân thay phiên nhau tưới nước vào buổi sáng sớm và dọn rác vào cuối tuần. Một số cây bị chết do nắng nóng kéo dài, nên ban tổ chức dự định chọn loại cây chịu hạn tốt hơn cho đợt trồng tiếp theo vào mùa mưa.',
  'Ứng dụng ghi chú mới cho phép người dùng sắp xếp trang theo cây thư mục và tìm kiếm theo tên. Trong tuần thử nghiệm đầu tiên, phần lớn phản hồi khen tốc độ mở trang, nhưng nhiều người chưa biết cách chia sẻ trang cho đồng nghiệp. Nhóm phát triển sẽ thêm phần hướng dẫn ngắn ở lần đăng nhập đầu tiên và đổi vị trí nút chia sẻ cho dễ thấy hơn.',
  'Chuyến công tác tại Đà Nẵng kéo dài bốn ngày với mục tiêu gặp ba đối tác mới. Hai đối tác đồng ý ký biên bản ghi nhớ, còn đối tác thứ ba cần thêm thời gian xem xét điều khoản thanh toán. Chi phí đi lại thấp hơn dự kiến vì đoàn đặt vé sớm. Phòng kinh doanh sẽ gửi báo cáo chi tiết và đề xuất kế hoạch hợp tác trong tuần tới.',
];
const WARM_UP_TEXT =
  'Thư viện trường mở thêm phòng đọc yên tĩnh ở tầng ba từ tháng sau. Sinh viên đặt chỗ trước qua trang web và được ngồi tối đa bốn giờ mỗi lượt. Nếu đến trễ quá mười lăm phút, chỗ sẽ được chuyển cho người kế tiếp trong danh sách chờ.';
const SAMPLES = ACTIONS.length * TEXTS.length;
const REQUEST_TIMEOUT = '120s';

const writeDuration = new Trend('ai_write_duration', true);
const writeSucceeded = new Rate('ai_write_succeeded');

export const options = {
  setupTimeout: '180s',
  scenarios: {
    ai: {
      executor: 'shared-iterations',
      vus: 1,
      iterations: SAMPLES,
      maxDuration: '12m',
    },
  },
  thresholds: {
    ai_write_duration: ['p(95)<=10000'],
    ai_write_succeeded: ['rate>=0.95'],
    ...Object.fromEntries(
      ACTIONS.map((action) => [
        `ai_write_duration{action:${action}}`,
        ['max>=0'],
      ]),
    ),
  },
  summaryTrendStats: ['count', 'avg', 'med', 'p(95)', 'max'],
};

function write({ token, workspaceId }, action, selectedText, type) {
  const params = {
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    tags: { type },
    timeout: REQUEST_TIMEOUT,
  };
  const response = http.post(
    `${API}/ai-assistant/ask`,
    JSON.stringify({
      workspaceId,
      instruction: INSTRUCTIONS[action],
      selectedText,
    }),
    params,
  );
  const result = response.status === 201 ? response.json('data') : null;
  if (result && result.conversationId) {
    http.patch(
      `${API}/ai-assistant/conversations/${result.conversationId}/archive`,
      null,
      { ...params, tags: { type: 'cleanup' } },
    );
  }
  const succeeded =
    result !== null &&
    result.status === 'GENERATION_CREATED' &&
    result.capability === `writing.${action.toLowerCase()}` &&
    result.generation.status === 'COMPLETED';
  return { response, result, succeeded };
}

export function setup() {
  const session = openSession();
  const { response, result } = write(session, 'IMPROVE', WARM_UP_TEXT, 'setup');
  if (!result) {
    throw new Error(`AI warm-up failed with status ${response.status}`);
  }
  if (result.generation) {
    console.log(
      `AI ready: ${result.generation.provider} ${result.generation.model}`,
    );
  }
  return session;
}

export default function (session) {
  const index = exec.scenario.iterationInTest;
  const action = ACTIONS[index % ACTIONS.length];
  const text = TEXTS[Math.floor(index / ACTIONS.length)];
  const { response, result, succeeded } = write(session, action, text, 'ai');
  check(succeeded, { 'writing result created': Boolean });
  writeSucceeded.add(succeeded);
  writeDuration.add(response.timings.duration, { action });
  if (!succeeded) {
    console.warn(
      `${action} failed: ${response.status} ${result ? result.status : ''} ${result ? result.reason : ''}`,
    );
  }
  sleep(1);
}

export function handleSummary(data) {
  return report('ai', /^ai_write/, data);
}
