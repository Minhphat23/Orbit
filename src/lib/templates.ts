import type { TaskPriority } from "@/types/database";

export interface ProjectTemplate {
  id: string;
  name: string;
  icon: string;
  description: string;
  tasks: Array<{ title: string; description: string; priority: TaskPriority }>;
}

export const PROJECT_TEMPLATES: ProjectTemplate[] = [
  {
    id: "blank",
    name: "Dự án trống",
    icon: "✨",
    description: "Tự tạo công việc từ đầu hoặc dùng AI chia việc",
    tasks: [],
  },
  {
    id: "web-app",
    name: "Đồ án Web / App",
    icon: "💻",
    description: "Khung chuẩn từ phân tích, thiết kế UI, code đến báo cáo",
    tasks: [
      {
        title: "Phân tích yêu cầu & vẽ sơ đồ Use Case / ERD",
        description: "Chốt chức năng MVP và thiết kế cơ sở dữ liệu.",
        priority: "high",
      },
      {
        title: "Thiết kế giao diện (Wireframe / Figma)",
        description: "Dựng các màn hình chính trên máy tính & điện thoại.",
        priority: "medium",
      },
      {
        title: "Xây dựng Backend & API cốt lõi",
        description: "Tạo bảng DB, xác thực người dùng và các API chính.",
        priority: "high",
      },
      {
        title: "Lập trình Frontend & ghép API",
        description: "Hoàn thiện giao diện, xử lý trạng thái loading và lỗi.",
        priority: "high",
      },
      {
        title: "Kiểm thử, viết báo cáo & làm slide bảo vệ",
        description: "Test toàn bộ luồng, chụp ảnh demo và chuẩn bị Q&A.",
        priority: "medium",
      },
    ],
  },
  {
    id: "presentation",
    name: "Thuyết trình nhóm",
    icon: "🎤",
    description: "Chia rõ khâu tìm tài liệu, làm slide và tập thuyết trình",
    tasks: [
      {
        title: "Chốt dàn ý & phân công nội dung từng phần",
        description: "Thống nhất bố cục 3 phần: Mở đầu, Nội dung, Kết luận.",
        priority: "high",
      },
      {
        title: "Nghiên cứu tài liệu & tổng hợp số liệu",
        description: "Thu thập nguồn uy tín và ví dụ thực tế minh họa.",
        priority: "high",
      },
      {
        title: "Thiết kế Slide thuyết trình",
        description: "Trình bày ngắn gọn, trực quan, ít chữ nhiều hình/biểu đồ.",
        priority: "medium",
      },
      {
        title: "Tập thuyết trình & canh thời gian",
        description: "Chạy thử cả nhóm, dự đoán câu hỏi phản biện từ lớp.",
        priority: "medium",
      },
    ],
  },
  {
    id: "research",
    name: "Báo cáo nghiên cứu khoa học",
    icon: "📚",
    description: "Chuẩn quy trình khảo sát, phân tích và định dạng báo cáo",
    tasks: [
      {
        title: "Tổng quan tài liệu (Literature Review)",
        description: "Đọc và tóm tắt 5-10 bài báo/tài liệu liên quan.",
        priority: "high",
      },
      {
        title: "Thiết kế bảng hỏi / thu thập dữ liệu",
        description: "Tạo form khảo sát hoặc bộ dữ liệu thử nghiệm.",
        priority: "high",
      },
      {
        title: "Phân tích dữ liệu & rút ra kết luận",
        description: "Tổng hợp biểu đồ, bảng số liệu và thảo luận kết quả.",
        priority: "high",
      },
      {
        title: "Hoàn thiện bản thảo & kiểm tra trích dẫn",
        description: "Định dạng chuẩn APA/IEEE, rà soát lỗi chính tả trước khi nộp.",
        priority: "medium",
      },
    ],
  },
];
