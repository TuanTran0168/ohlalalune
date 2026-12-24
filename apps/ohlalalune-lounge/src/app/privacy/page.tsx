import type { Metadata } from "next";
import Link from "next/link";

import { text } from "@/text/vi";

export const metadata: Metadata = { title: text.home.privacy };

export default function Page() {
  return (
    <main className="page">
      <header className="pageHeader">
        <h1>Riêng tư</h1>
        <p>
          <Link href="/">{text.siteName}</Link>
        </p>
      </header>
      <section>
        <h2>Chúng tôi giữ gì</h2>
        <p>
          Bạn không cần tài khoản. Trình duyệt giữ một cookie ngẫu nhiên để nhận ra bạn khi quay lại. Chúng tôi không hỏi email,
          số điện thoại hay vị trí.
        </p>
        <p>
          Chúng tôi giữ tên bạn tự đặt, bàn bạn ngồi, bài bạn xin và những bài bạn đã nghe, để làm cuống vé. Khách không quay lại
          trong 12 tháng thì các thông tin này bị xóa.
        </p>
      </section>
      <section>
        <h2>Trò chuyện</h2>
        <p>Tin nhắn tự xóa sau 24 giờ. Tin bị báo cáo được giữ lại lâu hơn để xem xét. Voice trong bàn không được ghi âm.</p>
        <p>Chỉ người cùng bàn thấy tên bạn. Người khác chỉ thấy tên khi bạn nhắn tin trong khu.</p>
      </section>
      <section>
        <h2>YouTube</h2>
        <p>
          Một số tiết mục dùng trình phát của YouTube. Khi xem các tiết mục đó, bạn đồng ý với{" "}
          <a href="https://www.youtube.com/t/terms" rel="noreferrer">
            Điều khoản dịch vụ của YouTube
          </a>
          , và Google xử lý dữ liệu theo{" "}
          <a href="https://policies.google.com/privacy" rel="noreferrer">
            Chính sách quyền riêng tư của Google
          </a>
          .
        </p>
      </section>
    </main>
  );
}
