/* eslint-disable @typescript-eslint/no-require-imports */
const ExcelJS = require('exceljs');
const path = require('path');

const wb = new ExcelJS.Workbook();
wb.creator = 'OpenAI';
wb.title = 'WBS Task Tracker - Finance App';
wb.subject = 'WBS và schedule 15 tuần';

const C = { navy: '1F4E78', blue: 'B4C7E7', white: 'FFFFFF', green: 'A9D18E', greenDark: '548235', purple: '8064A2', orange: 'F4B183', lightGreen: 'E2F0D9', border: 'A6A6A6', text: '1F2937' };
const FONT = 'Aptos';
const start = new Date(Date.UTC(2026, 7, 3));
const days = 15 * 7;
const dateAt = (n) => { const d = new Date(start); d.setUTCDate(d.getUTCDate() + n); return d; };
const weekdays = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

const weeks = [
  {
    phase: 'Khảo sát và khởi tạo',
    summary: 'Chốt phạm vi Finance App, vai trò người dùng và tiêu chí nghiệm thu.',
    tasks: [
      ['Phỏng vấn nghiệp vụ cửa hàng và lập backlog theo module', 'Analysis', 'Analysis', '1'],
      ['Thiết lập repository, môi trường dev/staging và quy ước branch', 'Implement', 'DevOps', '1'],
      ['Thiết kế sitemap User / Admin và luồng chính trên Figma', 'Implement', 'UX/UI', '2'],
      ['Review phạm vi, rủi ro và tiêu chí nghiệm thu với stakeholder', 'Release', 'Handover', '1'],
    ],
  },
  {
    phase: 'Tài khoản và phân quyền',
    summary: 'Xây dựng đăng ký, đăng nhập, phiên đăng nhập và bảo vệ route.',
    tasks: [
      ['User UI: đăng ký, đăng nhập, đăng xuất và quên mật khẩu', 'Implement', 'Frontend', '2'],
      ['Backend/API: OTP/email, hash mật khẩu, access token và refresh token', 'Implement', 'Backend', '2'],
      ['Admin UI: form đăng nhập, guard khu vực /admin và màn hình lỗi quyền', 'Implement', 'Frontend', '1'],
      ['Database: User, Session, Role; test auth và phân quyền User/Admin', 'Test', 'QC', '2'],
    ],
  },
  {
    phase: 'Catalog sản phẩm',
    summary: 'Hoàn thiện quản lý sản phẩm, biến thể, hình ảnh và danh mục.',
    tasks: [
      ['Admin UI: danh sách sản phẩm, tìm kiếm, lọc và phân trang', 'Implement', 'Frontend', '2'],
      ['Admin UI: tạo/sửa sản phẩm, giá vốn, giá bán, tồn kho và biến thể', 'Implement', 'Frontend', '2'],
      ['Backend/API + database: Product, ProductVariant, Category và upload ảnh', 'Implement', 'Backend', '2'],
      ['Test CRUD sản phẩm, validation giá/tồn kho và dữ liệu biến thể', 'Test', 'QC', '1'],
    ],
  },
  {
    phase: 'Website người dùng',
    summary: 'Xây dựng trang cửa hàng để khách xem, tìm kiếm và xem chi tiết sản phẩm.',
    tasks: [
      ['User UI: trang chủ, header, menu danh mục và khu vực sản phẩm nổi bật', 'Implement', 'Frontend', '2'],
      ['User UI: danh sách sản phẩm, tìm kiếm, lọc theo danh mục và giá', 'Implement', 'Frontend', '2'],
      ['User UI: chi tiết sản phẩm, chọn màu/size, giá và tồn kho', 'Implement', 'Frontend', '2'],
      ['API catalog, responsive test và kiểm tra trạng thái hết hàng', 'Test', 'QC', '1'],
    ],
  },
  {
    phase: 'Giỏ hàng và checkout',
    summary: 'Hoàn thiện giỏ hàng, địa chỉ nhận và tạo đơn hàng online.',
    tasks: [
      ['User UI: giỏ hàng, cập nhật số lượng, xóa sản phẩm và tính tạm tính', 'Implement', 'Frontend', '2'],
      ['User UI: checkout, địa chỉ giao hàng và lựa chọn phương thức thanh toán', 'Implement', 'Frontend', '2'],
      ['Backend/API: validate giỏ hàng, tồn kho, phí giao hàng và tạo Order/OrderItem', 'Implement', 'Backend', '2'],
      ['Test checkout lỗi tồn kho, giá thay đổi và tạo đơn thành công', 'Test', 'QC', '1'],
    ],
  },
  {
    phase: 'Khuyến mãi và membership',
    summary: 'Triển khai mã giảm giá, giảm theo membership và hiển thị số tiền đã giảm.',
    tasks: [
      ['Admin UI: CRUD mã giảm giá, thời hạn, hạn mức và loại giảm', 'Implement', 'Frontend', '2'],
      ['User UI: chọn/nhập coupon tại checkout và hiển thị tiền được giảm', 'Implement', 'Frontend', '1'],
      ['Backend/API + database: validate coupon, redemption và membership discount', 'Implement', 'Backend', '2'],
      ['Test coupon hết hạn, vượt hạn mức, cộng dồn giảm và hoàn tiền', 'Test', 'QC', '2'],
    ],
  },
  {
    phase: 'Thanh toán và vận chuyển',
    summary: 'Tích hợp thanh toán, phí vận chuyển và cập nhật trạng thái đơn.',
    tasks: [
      ['Admin UI: cấu hình thanh toán, vận chuyển và khuyến mãi phí ship', 'Implement', 'Frontend', '2'],
      ['Backend/API: tạo payment session, callback/webhook và xác thực chữ ký', 'Implement', 'Backend', '2'],
      ['Backend/API: tính phí ship, lưu quote và cập nhật trạng thái giao hàng', 'Implement', 'Backend', '2'],
      ['Test payment success/fail, callback lặp và đơn COD/online', 'Test', 'QC', '1'],
    ],
  },
  {
    phase: 'Quản lý đơn hàng Admin',
    summary: 'Xây dựng màn hình admin theo dõi và xử lý đơn online.',
    tasks: [
      ['Admin UI: danh sách đơn, tìm kiếm, lọc trạng thái và lọc thanh toán', 'Implement', 'Frontend', '2'],
      ['Admin UI: chi tiết đơn, khách nhận hàng, sản phẩm và lịch sử trạng thái', 'Implement', 'Frontend', '2'],
      ['Backend/API: đổi trạng thái, hủy đơn, hoàn tiền và cập nhật tồn kho', 'Implement', 'Backend', '2'],
      ['Test vòng đời đơn Pending đến Completed/Cancelled/Refunded', 'Test', 'QC', '1'],
    ],
  },
  {
    phase: 'Bán hàng tại shop',
    summary: 'Hoàn thiện tạo đơn offline, giảm giá tại shop và quản lý thanh toán.',
    tasks: [
      ['Admin UI: tạo đơn tại shop, chọn sản phẩm/biến thể và khách hàng', 'Implement', 'Frontend', '2'],
      ['Admin UI: nhập giảm tiền, coupon, tiền khách trả và tiền còn thiếu', 'Implement', 'Frontend', '1'],
      ['Backend/API: tạo/sửa đơn offline, trừ tồn kho và tính lợi nhuận', 'Implement', 'Backend', '2'],
      ['Test đơn tại shop, in/xuất hóa đơn và kiểm tra số liệu doanh thu', 'Test', 'QC', '2'],
    ],
  },
  {
    phase: 'Tài chính ngày và tháng',
    summary: 'Xây dựng dashboard doanh thu, chi phí và báo cáo tài chính.',
    tasks: [
      ['Admin UI: chi tiết ngày, doanh thu tiền mặt/chuyển khoản và sản phẩm bán', 'Implement', 'Frontend', '2'],
      ['Admin UI: chi tiết tháng, thêm/sửa/xóa chi phí và tổng hợp kết quả', 'Implement', 'Frontend', '2'],
      ['Backend/API: tổng hợp doanh thu, chi phí, lợi nhuận và dữ liệu theo ngày', 'Implement', 'Backend', '2'],
      ['Test đối soát đơn hàng, chi phí và số còn lại cuối tháng', 'Test', 'QC', '1'],
    ],
  },
  {
    phase: 'Báo cáo và hóa đơn',
    summary: 'Chuẩn hóa hóa đơn và xuất báo cáo Excel phục vụ vận hành.',
    tasks: [
      ['Admin UI: xem trước, phát hành, tải PDF và in hóa đơn', 'Implement', 'Frontend', '2'],
      ['Backend/API: invoice snapshot, số hóa đơn, trạng thái và public invoice URL', 'Implement', 'Backend', '2'],
      ['Backend/API: xuất Excel sản phẩm bán, chi phí và sheet tổng hợp tháng', 'Implement', 'Backend', '2'],
      ['Test số liệu Excel: doanh thu - chi phí = số tiền còn lại', 'Test', 'QC', '1'],
    ],
  },
  {
    phase: 'Nội dung và chăm sóc khách hàng',
    summary: 'Hoàn thiện banner, chính sách, đánh giá và dữ liệu hỗ trợ khách hàng.',
    tasks: [
      ['Admin UI: quản lý banner, chính sách và nội dung hiển thị website', 'Implement', 'Frontend', '2'],
      ['User UI: trang chính sách, đánh giá sản phẩm và lịch sử đánh giá', 'Implement', 'Frontend', '2'],
      ['Backend/API + database: moderation đánh giá, trạng thái duyệt và nội dung', 'Implement', 'Backend', '2'],
      ['Test quyền admin, nội dung rỗng và hiển thị mobile', 'Test', 'QC', '1'],
    ],
  },
  {
    phase: 'Thông báo và vận hành',
    summary: 'Bổ sung thông báo admin/user và công cụ vận hành hệ thống.',
    tasks: [
      ['Admin UI/User UI: trung tâm thông báo, badge chưa đọc và trạng thái đọc', 'Implement', 'Frontend', '2'],
      ['Backend/API: tạo notification khi có đơn mới, thanh toán và cập nhật đơn', 'Implement', 'Backend', '2'],
      ['Backend: cron/outbox gửi email hoặc push và retry khi lỗi', 'Implement', 'Backend', '2'],
      ['Test notification duplicate, retry và quyền xem dữ liệu', 'Test', 'QC', '1'],
    ],
  },
  {
    phase: 'Tích hợp và bảo mật',
    summary: 'Tích hợp toàn hệ thống, rà soát bảo mật và hiệu năng các luồng chính.',
    tasks: [
      ['Integration test: User mua hàng từ catalog đến thanh toán và theo dõi đơn', 'Test', 'QC', '2'],
      ['Integration test: Admin xử lý đơn, cập nhật kho và xem báo cáo tài chính', 'Test', 'QC', '2'],
      ['Security review: auth, phân quyền, validation, upload và API abuse', 'Test', 'Security', '2'],
      ['Performance check: truy vấn danh sách sản phẩm, dashboard và export', 'Test', 'Performance', '1'],
    ],
  },
  {
    phase: 'UAT và sửa lỗi',
    summary: 'Chạy nghiệm thu theo kịch bản thực tế và đóng các lỗi còn lại.',
    tasks: [
      ['Chuẩn bị UAT checklist cho User và Admin theo từng module', 'Analysis', 'Analysis', '1'],
      ['Thực thi UAT: đăng ký, mua hàng, thanh toán, xử lý đơn và báo cáo', 'Test', 'QC', '2'],
      ['Phân loại lỗi, sửa frontend/backend và cập nhật test regression', 'Implement', 'Bugfix', '2'],
      ['Xác nhận tiêu chí nghiệm thu và chốt danh sách known issues', 'Release', 'Handover', '1'],
    ],
  },
  {
    phase: 'Triển khai và bàn giao',
    summary: 'Đưa hệ thống lên production, hướng dẫn vận hành và hoàn thiện tài liệu.',
    tasks: [
      ['Chuẩn bị production env, secret, database migration và backup/rollback', 'Implement', 'DevOps', '2'],
      ['Deploy frontend/backend, kiểm tra health check và log lỗi', 'Release', 'Release', '2'],
      ['Đào tạo admin: sản phẩm, đơn hàng, chi phí, báo cáo và hóa đơn', 'Release', 'Training', '1'],
      ['Bàn giao source, tài liệu API, tài liệu vận hành và biên bản nghiệm thu', 'Release', 'Handover', '2'],
    ],
  },
];

const taskRows = [];
let taskId = 1600;
weeks.forEach(({ phase, summary, tasks }, wi) => {
  const s = wi * 7;
  taskRows.push({ parent: true, week: wi + 1, phase, summary, start: s, end: s + 6 });
  const detail = tasks.map(([task, level3, level4, est], taskIndex) => ({
    level3,
    level4,
    task,
    type: level4 === 'Frontend' || level4 === 'UX/UI' ? 'Frontend' : level3 === 'Test' ? 'QC' : level3 === 'Release' ? 'Release' : level4,
    assignee: 'Tôi',
    est: Number(est),
    start: s + Math.min(taskIndex, 5),
    end: s + Math.min(taskIndex + Math.max(Number(est) - 1, 0), 6),
    week: wi + 1,
    phase,
    summary,
    taskId: ++taskId,
  }));
  taskRows.push(...detail);
});

function fill(cell, color) { cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: color } }; }
function border(cell) { cell.border = { top: { style: 'thin', color: { argb: C.border } }, bottom: { style: 'thin', color: { argb: C.border } }, left: { style: 'thin', color: { argb: C.border } }, right: { style: 'thin', color: { argb: C.border } } }; }
function base(cell, align = 'left') { cell.font = { name: FONT, size: 10, color: C.text }; cell.alignment = { vertical: 'center', horizontal: align, wrapText: true }; border(cell); }
function styleRow(row, color = C.white) { row.eachCell((cell) => { base(cell); fill(cell, color); }); row.height = 24; }

// WBS / Tasks sheet
const wbs = wb.addWorksheet('WBS-Tasks');
wbs.views = [{ state: 'frozen', xSplit: 6, ySplit: 3 }];
wbs.mergeCells('A1:T1'); wbs.getCell('A1').value = 'WBS / TASK TRACKER - FINANCE APP';
wbs.getCell('A1').font = { name: FONT, size: 15, bold: true, color: C.white }; wbs.getCell('A1').alignment = { vertical: 'middle', horizontal: 'left' }; fill(wbs.getCell('A1'), C.navy); wbs.getRow(1).height = 30;
wbs.mergeCells('A2:T2'); wbs.getCell('A2').value = '15 tuần: 03/08/2026 - 15/11/2026 | Trạng thái mẫu: Closed | G%: 100%'; wbs.getCell('A2').font = { name: FONT, italic: true, color: '5B6573' };
const wbsHeaders = ['#', 'Level 1', 'Level 2', 'Level 3', 'Level 4', 'Selected #', 'Task', 'Note', 'Status', 'Type', 'Assignee', 'Est. (d)', 'G%', '%', 'Phase', 'TaskID', 'Link1', 'Link2', 'Link3', 'ProductName'];
const wh = wbs.addRow(wbsHeaders); wh.height = 30;
wh.eachCell((cell, i) => { base(cell, 'center'); cell.font = { name: FONT, size: 10, bold: true, color: C.text }; fill(cell, i === 9 ? 'FFF200' : C.blue); });
let number = 1;
taskRows.forEach((r, idx) => {
  if (r.parent) {
    const row = wbs.addRow([number++, '', `2026-${String(r.week).padStart(2, '0')} ${r.phase}`, '', '', '', r.summary, '', '', '', '', '', '', '', r.week, '', '', '', '', 'FinanceApp']);
    styleRow(row, C.lightGreen); row.eachCell((cell) => { cell.font = { name: FONT, size: 10, bold: true, color: C.text }; }); row.height = 26;
  } else {
    const row = wbs.addRow([number++, 'Finance App', `2026-${String(r.week).padStart(2, '0')}`, r.level3, r.level4, '☑', r.task, r.level3 === 'Test' ? 'Đã kiểm tra theo kế hoạch' : 'Đã hoàn tất theo kế hoạch', 'Closed', r.type, r.assignee, r.est, 1, '100%', r.week, r.taskId, `https://example.com/task/${r.taskId}`, '', '', 'FinanceApp']);
    styleRow(row, idx % 2 ? C.white : 'F7FBFD');
    row.getCell(6).alignment = { horizontal: 'center', vertical: 'center' }; row.getCell(9).font = { name: FONT, size: 10, bold: true, color: C.greenDark }; fill(row.getCell(9), C.lightGreen);
    row.getCell(10).font = { name: FONT, size: 10, color: r.type === 'QC' ? C.purple : C.greenDark }; fill(row.getCell(10), r.type === 'QC' ? 'E4DFEC' : C.lightGreen); row.getCell(13).numFmt = '0%';
    row.getCell(17).font = { name: FONT, size: 9, color: '0563C1', underline: true };
  }
});
wbs.autoFilter = { from: 'A3', to: `T${wbs.rowCount}` };
wbs.columns = [
  { width: 5 }, { width: 16 }, { width: 22 }, { width: 13 }, { width: 15 }, { width: 10 }, { width: 48 }, { width: 28 }, { width: 12 }, { width: 12 }, { width: 17 }, { width: 10 }, { width: 8 }, { width: 8 }, { width: 8 }, { width: 10 }, { width: 34 }, { width: 14 }, { width: 14 }, { width: 15 },
];

// Schedule / Gantt sheet
const sch = wb.addWorksheet('Schedule');
sch.views = [{ state: 'frozen', xSplit: 10, ySplit: 4 }];
const timelineStartCol = 9;
sch.mergeCells('A1:H1'); sch.getCell('A1').value = 'SCHEDULE - 15 WEEK GANTT VIEW'; sch.getCell('A1').font = { name: FONT, size: 15, bold: true, color: C.white }; sch.getCell('A1').alignment = { vertical: 'middle', horizontal: 'left' }; fill(sch.getCell('A1'), C.navy); sch.getRow(1).height = 30;
sch.mergeCells('A2:H2'); sch.getCell('A2').value = 'WBS / Task'; sch.getCell('A2').font = { name: FONT, bold: true, color: C.white }; fill(sch.getCell('A2'), C.navy); sch.getCell('A2').alignment = { horizontal: 'center', vertical: 'center' };
let month = null;
for (let i = 0; i < days; i++) { const d = dateAt(i); const key = `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`; if (!month || month.key !== key) { month = { key, start: i, end: i }; const end = (() => { let j = i; while (j + 1 < days && `${dateAt(j + 1).getUTCFullYear()}/${String(dateAt(j + 1).getUTCMonth() + 1).padStart(2, '0')}` === key) j++; return j; })(); month.end = end; sch.mergeCells(1, timelineStartCol + i, 1, timelineStartCol + end); const c = sch.getCell(1, timelineStartCol + i); c.value = key; c.font = { name: FONT, bold: true, color: C.white }; c.alignment = { horizontal: 'center', vertical: 'center' }; fill(c, C.navy); } }
for (let wi = 0; wi < 15; wi++) { const c1 = timelineStartCol + wi * 7; const c2 = c1 + 6; sch.mergeCells(2, c1, 2, c2); const c = sch.getCell(2, c1); c.value = `W${String(wi + 1).padStart(2, '0')}`; c.font = { name: FONT, bold: true, color: C.white }; c.alignment = { horizontal: 'center', vertical: 'center' }; fill(c, wi % 2 ? C.greenDark : C.purple); }
for (let i = 0; i < days; i++) { const col = timelineStartCol + i; const d = dateAt(i); const c3 = sch.getCell(3, col); const c4 = sch.getCell(4, col); c3.value = d.getUTCDate(); c4.value = weekdays[i % 7]; [c3, c4].forEach((c) => { base(c, 'center'); c.font = { name: FONT, size: 9, bold: true, color: C.text }; fill(c, (i % 7 >= 5) ? 'E7E6E6' : (Math.floor(i / 7) % 2 ? 'E2F0D9' : 'FCE4D6')); }); }
const staticHeaders = ['#', 'Level 1', 'Level 2', 'Total', 'Front', 'QC', 'Total %', 'TaskID']; const staticRow = sch.getRow(4); staticHeaders.forEach((v, i) => { const c = staticRow.getCell(i + 1); c.value = v; base(c, 'center'); c.font = { name: FONT, size: 10, bold: true }; fill(c, C.blue); });
let schedNum = 1;
taskRows.forEach((r) => {
  const values = r.parent ? [schedNum++, '', `W${String(r.week).padStart(2, '0')} ${r.phase}`, '', '', '', '', ''] : [schedNum++, 'Finance App', `W${String(r.week).padStart(2, '0')}`, r.est, r.type === 'Frontend' ? r.est : 0, r.type === 'QC' ? r.est : 0, 1, r.taskId];
  const row = sch.addRow(values); styleRow(row, r.parent ? C.lightGreen : C.white); if (r.parent) { row.height = 25; row.eachCell((cell) => { cell.font = { name: FONT, size: 10, bold: true }; }); }
  for (let i = 0; i < days; i++) { const cell = row.getCell(timelineStartCol + i); base(cell, 'center'); if (r.parent) fill(cell, C.lightGreen); else if (i >= r.start && i <= r.end) { const barColor = r.type === 'QC' ? C.purple : (r.type === 'Release' ? C.orange : (r.type === 'Analysis' ? C.blue : C.green)); fill(cell, barColor); cell.value = i === r.start ? '▶' : ''; cell.font = { name: FONT, size: 9, bold: true, color: r.type === 'QC' ? C.white : C.greenDark }; } else fill(cell, (i % 7 >= 5) ? 'F2F2F2' : C.white); }
});
const legendRow = sch.getRow(sch.rowCount + 2); legendRow.getCell(2).value = 'Legend'; legendRow.getCell(2).font = { name: FONT, bold: true };
[['Frontend', C.green], ['QC', C.purple], ['Release / Milestone', C.orange]].forEach(([label, color], i) => { const c1 = legendRow.getCell(3 + i * 2); const c2 = legendRow.getCell(4 + i * 2); c1.value = label; c2.value = ''; fill(c2, color); base(c1); base(c2); });
sch.columns = [{ width: 5 }, { width: 15 }, { width: 23 }, { width: 8 }, { width: 8 }, { width: 8 }, { width: 9 }, { width: 10 }]; for (let i = 0; i < days; i++) sch.getColumn(timelineStartCol + i).width = 3.3;
for (const sheet of [wbs, sch]) { sheet.properties.defaultRowHeight = 20; sheet.pageSetup.orientation = 'landscape'; sheet.pageSetup.fitToPage = true; sheet.pageSetup.fitToWidth = 1; sheet.pageSetup.fitToHeight = 0; sheet.headerFooter.oddFooter = '&LFinance App - WBS / Schedule&RPage &P / &N'; }
const out = path.join(__dirname, '..', 'docs', 'schedule_15_tuan_thang_08_2026.xlsx'); wb.xlsx.writeFile(out).then(() => console.log(out)).catch((err) => { console.error(err); process.exitCode = 1; });
