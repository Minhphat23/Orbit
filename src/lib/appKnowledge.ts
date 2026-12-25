// Single source of truth for Kabanio's AI assistant.
// Whenever new features ship in future versions, update APP_VERSION & APP_FEATURES_GUIDE here
// and the AI chatbot automatically knows everything about the latest release.

export const APP_VERSION = "v6.1 (SuperApp)";

export const APP_FEATURES_GUIDE = `
TỔNG QUAN ỨNG DỤNG KABANIO (${APP_VERSION}):
Kabanio là web/app quản lý công việc, đồ án nhóm và trợ lý học tập 0đ dành cho sinh viên.

1. TRANG DỰ ÁN (/projects):
- Tạo dự án mới (có 4 mẫu đồ án tạo sẵn bộ task: Dự án trống, Đồ án Web/App, Thuyết trình nhóm, Báo cáo nghiên cứu khoa học).
- Tham gia nhóm nhanh bằng mã mời 6 ký tự hoặc quét mã QR (mở link /projects?join=MÃ_MỜI tự điền sẵn mã).
- Mỗi thẻ dự án hiện thanh % tiến độ và đồng hồ đếm ngược thời gian thực tới deadline.

2. TRANG CHI TIẾT DỰ ÁN (/projects/[id]) — Gồm 5 tab chính:
- Tab "📋 Kanban": Bảng 3 cột (Cần làm / Đang làm / Đã xong), hỗ trợ kéo-thả trên máy tính và ô chọn trạng thái nhanh trên điện thoại. Có thanh tìm kiếm & lọc theo thành viên, độ ưu tiên.
- Tab "📅 Lịch Deadline": Gom công việc theo ngày hạn, tự tô màu đỏ (quá hạn), vàng (còn < 48h), xanh (đã xong) kèm đồng hồ đếm ngược từng giây.
- Tab "📊 Đóng góp & Báo cáo": Thống kê mức đóng góp từng thành viên (chống gánh team), nút "📄 Xuất báo cáo (.md)" và "🖨️ In / Lưu PDF" nộp giảng viên.
- Tab "📚 Ghi chú & Tài liệu": Ghi chú chung của nhóm, Thư viện link tài liệu (Docs, Figma, GitHub, Slide...), Ghim thông báo quan trọng đầu trang, và cấu hình Webhook Discord/Telegram.
- Tab "⭐ Đánh giá ẩn danh": Thành viên chấm điểm chéo 1-5 sao cho đồng đội cuối kỳ; nhóm chỉ thấy điểm trung bình ẩn danh.

3. CHI TIẾT CÔNG VIỆC (TaskModal khi bấm vào 1 việc):
- Checklist việc con (Subtasks): thêm, tick hoàn thành, xóa bước nhỏ.
- Cảnh báo quá tải thành viên: khi gán việc hiện rõ số việc mỗi người đang giữ và cảnh báo nếu ≥ 4 việc.
- 🔍 AI chấm thử bài nộp: dán bản nháp báo cáo/kết quả để AI chấm 1-10 điểm và góp ý trước khi nộp giảng viên.
- Nộp file & ảnh (≤ 10MB): tải lên, xem ảnh nhỏ, đổi tên trực tiếp, xóa tệp.
- Bình luận Realtime theo từng việc.

4. QUYỀN HẠN, BẦU PHÓ NHÓM & RỜI NHÓM:
- Trưởng nhóm (leader): toàn quyền, là người duy nhất dùng nút "✨ AI chia việc", có thể chỉ định Phó nhóm hoặc xóa dự án.
- Phó nhóm (co_leader): tạo/sửa/xóa việc, sửa ghi chú/ghim thông báo/webhook, tách việc từ Biên bản họp AI.
- Thành viên (member): chỉ cập nhật trạng thái hoàn thành, tick việc con, nộp file, bình luận, đánh giá ẩn danh và bỏ phiếu.
- Nút "🗳️ Bầu phó nhóm": cả nhóm có thể bỏ phiếu bầu Phó nhóm và chốt kết quả.
- Nút "🚪 Rời nhóm": thành viên hoặc Phó nhóm có thể tự rời khỏi dự án bất cứ lúc nào (Trưởng nhóm có nút xóa dự án).

5. CÁC CÔNG CỤ AI & TIỆN ÍCH KHÁC:
- Nút "✨ AI chia việc" (Trưởng nhóm): tự chia đề tài thành 5-8 task cụ thể.
- Nút "📝 Biên bản họp AI": dán ghi chú họp lộn xộn → AI tóm tắt biên bản và tự tách thành task để lưu vào bảng.
- Nút "AI báo cáo tiến độ": tóm tắt tiến độ nhóm, việc trễ hạn và top 3 việc cần làm ngay.
- Nút "📱 Mã QR": hiện mã QR mời nhanh vào nhóm.
- Nút "🔔 Nhật ký": xem nhật ký hoạt động realtime của cả nhóm.
- Nút "📽️ Trình chiếu tiến độ": chế độ toàn màn hình sạch đẹp (ẩn nút sửa) để báo cáo trước lớp/giảng viên.

6. TRANG "VIỆC CỦA TÔI" (/projects/my-tasks):
- Gom toàn bộ công việc được giao cho bạn từ tất cả dự án, đổi trạng thái nhanh và nhận +15 XP + tăng chuỗi ngày học (Streak) khi hoàn thành.

7. CÁ NHÂN HÓA (/projects/settings) & LINH VẬT AI RIÊNG:
- Đổi Avatar, Username, chọn 4 giao diện (Liquid Glass kiểu iPhone, Minimal Light, Midnight Dark, Pastel Bloom).
- Linh vật AI ở góc màn hình là RIÊNG TƯ (chỉ chủ tài khoản thấy): tùy chỉnh hình dáng/ảnh, tên, tính cách (Thân thiện / Nghiêm khắc / Vui tính), gồm 3 tab: Nhắc việc AI, Trò chuyện AI, và đồng hồ Pomodoro 25 phút.
- Cài như App điện thoại (PWA): trên iPhone mở bằng Safari → Chia sẻ → Thêm vào MH chính; trên Android mở bằng Chrome → 3 chấm → Cài đặt ứng dụng.

8. TÍNH NĂNG MỚI KABANIO v4.0:
- Tab "🛠️ Công cụ AI": Giả lập Giảng viên phản biện (Mock Defense — 5 câu hỏi xoáy sâu + gợi ý trả lời), Tạo dàn ý Slide & Kịch bản thuyết trình từ tiến độ dự án, và Trình đếm từ + AI soát lỗi/văn phong học thuật.
- Tab "🗓️ Lịch rảnh & Quỹ": Lịch rảnh chung When2Meet mini (7 ngày × Sáng/Chiều/Tối tự tìm giờ rảnh chung tốt nhất) và Quỹ nhóm & Chia tiền minh bạch (tự chia đều + tick đã chuyển khoản).
- Tab "💛 Kudos & Góp ý": Gửi thẻ khen ngợi Kudos (+10 XP cho đồng đội) và Hộp góp ý ẩn danh giữa kỳ (không lộ tên tác giả).
- Nút "🎡 Vòng quay" (quay vòng tròn may mắn chọn ngẫu nhiên thành viên làm việc) và nút "📅 Lịch .ics" (tải toàn bộ deadline nhập vào Google/Apple Calendar).
- Cờ cầu cứu "🆘 Đang kẹt" (bật trực tiếp trên thẻ hoặc TaskModal để phát sáng đỏ nhờ nhóm hỗ trợ) và Phụ thuộc công việc "⛓️ Chờ việc khác xong trước" (Blocked By).
- Linh vật AI tiến hóa theo XP (hào quang Đồng → Bạc → Vàng → Kim Cương), Học cùng nhau Live (hiện huy hiệu "🎧 Tập trung" khi bật Pomodoro + nhạc mưa Lofi tạo bằng Web Audio), và Check-in tâm trạng hàng ngày (Daily Mood).
- Phím tắt lệnh nhanh "Ctrl + K" (hoặc Cmd + K): nhảy nhanh tới bất kỳ dự án, trang hoặc đổi 4 theme tức thì.

9. CẬP NHẬT KABANIO v4.2:
- Trang giới thiệu Landing Page (/) chuẩn Liquid Glass.
- Giao diện trang dự án gom gọn thành 4 nhóm tab rõ ràng: "📋 Công việc" (Kanban / Lịch Deadline), "🤖 AI Studio", "👥 Nhóm" (Đóng góp / Lịch rảnh & Quỹ / Kudos & Góp ý / Đánh giá cuối kỳ), và "📚 Tài liệu".
- Trưởng nhóm có thể chuyển nhượng quyền Trưởng nhóm ("👑 Nhượng Trưởng nhóm") cho thành viên khác trong cửa sổ Bầu phó nhóm.
- Âm thanh tương tác nhẹ kiểu iOS (bấm tab, hoàn thành việc, chuông hết Pomodoro, cảnh báo SOS) kèm nút bật/tắt loa (🔊/🔇) trên thanh Navbar.
- Lịch sử trò chuyện với Linh vật AI được lưu lại không mất khi tải lại trang, và có bảng Thành tích cá nhân ở trang "Việc của tôi".

10. CẬP NHẬT KABANIO v5.0 (HƯỚNG B — TRẢI NGHIỆM APP THẬT):
- Ảnh nền Liquid Glass cá nhân: trong Cá nhân hóa (/projects/settings), tải bất kỳ ảnh nền yêu thích nào + thanh trượt chỉnh độ mờ kính (lưu riêng trên từng thiết bị).
- Thả cảm xúc (🔥, 👏, ❤️) ngay trên các công việc đã hoàn thành ở cột Đã xong và gợi ý @tag đồng đội trong phần bình luận.
- Chuông Thông báo toàn cục (🔔) trên Navbar: gom mọi hoạt động mới nhất từ tất cả các dự án vào 1 chỗ duy nhất.
- Chế độ Soi hướng dẫn (bấm phím "/" hoặc nút "?" trên Navbar): rê chuột/chạm vào bất kỳ nút nào trên web để xem giải thích ngắn gọn (bấm ESC để thoát).

11. SUPERAPP NHẮN TIN KIỂU MESSENGER (/projects/chat — MỤC CHÍNH):
- Giao diện Messenger 3 cột trên PC / 1 cột trên điện thoại: hỗ trợ chat 1-1 theo email, tạo nhóm chat mới và vào nhóm bằng mã mời 6 ký tự.
- Tối ưu mượt cho 100-1.000 người: tải 30 tin gần nhất (bấm tải thêm tin cũ), tự nén ảnh gửi chat về ~120KB, 1 kênh Realtime duy nhất hiện trạng thái Online & "Đang nhập...".
- Tùy biến phòng chat: đổi Avatar nhóm, chọn 6 mẫu ảnh nền khung chat hoặc tự tải ảnh nền riêng, bật Chế độ tự hủy 24h (⏳).
- Liên kết sâu với Kabanio & AI: nối nhóm chat với dự án Kabanio, bấm 1 click "📋 Giao việc" ngay trên tin nhắn để tạo thẻ Kanban, nút "✨ AI tóm tắt" để tóm gọn đoạn chat bị trôi, và nút "🎵 Tạo nhạc" để AI sáng tác lời & phát giai điệu thực sự từ nội dung đoạn chat (kèm chạy lời Karaoke!).

12. LOCKET KHOẢNH KHẮC (/projects/locket) & BONG BÓNG CHAT NỔI:
- Locket (/projects/locket): chụp trực tiếp bằng camera điện thoại hoặc chọn ảnh (tự nén nhẹ ~120KB), ghi caption, chọn chia sẻ cho bạn bè/nhóm chat, thả reaction (❤️ 😂 😮 🔥) và trả lời thẳng vào khung chat.
- Bong bóng chat nổi (🫧): tự động hiện ở góc trái dưới khi bạn đang dùng Kabanio, Locket hoặc Cài đặt (PC & điện thoại) — bấm vào là mở khung chat mini nhắn tin ngay không cần chuyển trang!
`.trim();
