# Kabanio — Quản lý Dự án & Đồ án Nhóm (0đ cho Sinh viên)

Web quản lý công việc, tiến độ đồ án nhóm, tương tác realtime và trợ lý AI cá nhân hóa bằng **Next.js + Supabase + Gemini API (`gemini-3.5-flash-lite`)**.

## Tính năng nổi bật
- **Giao diện tùy chỉnh 4 Theme:** Mặc định **Liquid Glass** (kính mờ kiểu iPhone), `Minimal Light`, `Midnight Dark`, `Pastel Bloom`.
- **Hồ sơ & Linh vật AI riêng:** Tùy chỉnh Avatar, Username và **Linh vật AI riêng (chỉ bạn thấy)** kèm AI nhắc việc cá nhân + đồng hồ **Pomodoro 25 phút**.
- **Phân quyền 3 cấp & Bầu phó nhóm:** Trưởng nhóm dùng AI chia việc & chỉ định Phó nhóm; cả nhóm có thể bỏ phiếu bầu Phó nhóm; Thành viên chỉ cập nhật trạng thái hoàn thành, bình luận và nộp file.
- **Kanban kéo thả, Lịch Deadline & Nộp file:** Kéo thả công việc giữa 3 cột, xem Lịch Deadline, upload/đổi tên/xóa file & ảnh nộp bài (≤ 10MB).
- **QR mời nhanh, Nhật ký & Báo cáo đóng góp:** Quét mã QR vào nhóm ngay, nhật ký thông báo realtime, bảng đo mức đóng góp (chống gánh team) + xuất báo cáo `.md` / in PDF.

## 1. Cấu hình Supabase & Gemini (Miễn phí)
1. Tạo project mới tại [supabase.com](https://supabase.com).
2. Vào **SQL Editor**, chạy lần lượt 5 file sau:
   - `supabase/schema.sql`
   - `supabase/rls.sql`
   - `supabase/v2_wave_a.sql` (Profiles, User Preferences, bucket `avatars`)
   - `supabase/v2_wave_b.sql` (Phân quyền 3 cấp, Bầu phó nhóm, bucket `attachments`)
   - `supabase/v2_wave_c.sql` (Nhật ký thông báo `activity_logs`)
   - `supabase/v3_all.sql` (Checklist việc con, Thư viện tài liệu, Chấm điểm chéo ẩn danh, Ghim thông báo, Ghi chú chung, Webhook & XP/Streak)
   - `supabase/v4_all.sql` (Lịch rảnh chung, Quỹ nhóm chia tiền, Kudos, Góp ý ẩn danh, Cờ SOS, Phụ thuộc việc, Daily Mood, Live Focus & tự cấp quyền GRANT)
3. Bật Realtime: vào **Database → Publications → `supabase_realtime`** và bật cho 3 bảng `tasks`, `task_comments`, `activity_logs`.
4. Lấy `Project URL` và `anon public key` trong **Project Settings → API**.
5. Lấy `GEMINI_API_KEY` miễn phí tại [aistudio.google.com](https://aistudio.google.com).

## 2. Chạy trên máy (Local)
```bash
cp .env.example .env.local
# Điền NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, GEMINI_API_KEY
npm install
npm run dev
```
Mở `http://localhost:3000`.

## 3. Deploy miễn phí lên Vercel
1. Đẩy thư mục này lên GitHub (không đẩy `.env.local`).
2. Import repo tại [vercel.com](https://vercel.com), thêm 3 biến môi trường ở trên và bấm **Deploy**.
3. Copy link `https://*.vercel.app` dán vào Supabase → **Authentication → URL Configuration → Site URL**.

## 4. Tải file Android `.apk` miễn phí (không cần cài Android Studio)
1. Vào GitHub repo của bạn → tab **Actions → Build Kabanio Android APK → Run workflow**.
2. Chờ ~2 phút chạy xong → kéo xuống mục **Artifacts** → tải **`Kabanio-Android-APK`** (chứa file `Kabanio.apk`).
3. Gửi `Kabanio.apk` sang điện thoại Android và bấm cài đặt! App tự đồng bộ mọi cập nhật mới từ Vercel.
