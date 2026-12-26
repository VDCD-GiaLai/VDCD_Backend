# Chatbot tư vấn: cài Chatwoot

Khách chat trên website → Chatwoot → webhook → backend (module `chatbot`) → Gemini.

## 1. Máy chủ chat (một lần)

Máy riêng khoảng 4 GB RAM, trỏ DNS `chat.<tên miền>` về máy đó.

```bash
cp .env.example .env    # điền các giá trị
docker compose run --rm rails bundle exec rails db:chatwoot_prepare
docker compose up -d
```

Mở `https://chat.<tên miền>` và tạo tài khoản quản trị **ngay** sau khi chạy.

## 2. Trong Chatwoot

1. Hộp thư > Thêm > Website. Ở lời chào ghi rõ khách đang nói chuyện với **trợ lý AI**
   (yêu cầu của Luật Trí tuệ nhân tạo). Tắt "thu thập email". Thêm nhân viên trực.
2. Lấy `website token` của hộp thư.
3. Tạo Agent Bot (Cài đặt > Bots), URL:
   `https://<tên miền API>` + đường dẫn webhook chép từ trang Cấu hình của admin.
   Chép token của bot.
4. Gắn bot vào hộp thư website (hộp thư > tab Bot).

## 3. Trang admin > Cấu hình hệ thống > Chatbot tư vấn

Điền địa chỉ Chatwoot và token bot, chỉnh giọng điệu, hỏi thử, rồi bật bot.

## 4. Website (Vercel)

```
NEXT_PUBLIC_CHATWOOT_URL=https://chat.<tên miền>
NEXT_PUBLIC_CHATWOOT_TOKEN=<website token>
```

Deploy lại website. Bỏ trống hai biến thì khung chat không hiện.

## 5. Các kênh khác

Mọi kênh gom về chung hộp thư. Gắn bot vào hộp thư nào thì bot trả lời ở đó.

**Email.** Hộp thư > Thêm > Email, nhập IMAP/SMTP của hộp thư tư vấn. Gắn bot thì
bot chỉ viết **nháp** vào ghi chú nội bộ, nhân viên sửa rồi tự gửi.

**Facebook.** Tạo ứng dụng tại developers.facebook.com (thêm Messenger), điền
`FB_*` vào `.env`, chạy `docker compose up -d`, rồi Hộp thư > Thêm > Messenger.
Meta phải duyệt quyền `pages_messaging` thì khách thật mới nhắn được.

**TikTok.** Cần tài khoản doanh nghiệp và ứng dụng được TikTok cấp quyền nhắn
tin. Điền `TIKTOK_*`, chạy lại, rồi Hộp thư > Thêm > TikTok.

**Zalo OA.** Chatwoot không có sẵn kênh Zalo, backend làm cầu nối:

1. Hộp thư > Thêm > API. Webhook URL: `https://<tên miền API>` + đường dẫn "trả
   lời ra Zalo" chép từ admin. Gắn bot, chép **Inbox Identifier**.
2. Trên developers.zalo.me: tạo ứng dụng, liên kết OA, bật quyền gửi tin, đặt
   webhook `https://<tên miền API>/api/v1/chatbot/zalo` và bật sự kiện khách gửi tin.
3. Lấy refresh token cho OA (công cụ API Explorer), rồi điền App ID, khóa ứng
   dụng, OA secret key, refresh token, Inbox Identifier trên admin.

Zalo chỉ cho trả lời trong thời gian giới hạn sau tin cuối của khách. Quá hạn thì
cuộc chat có ghi chú "CHƯA gửi được". Chưa thử với OA thật.

## Vận hành

- Sao lưu volume `pg` và `storage` hằng ngày.
- Bot chỉ đọc nội dung đã đăng, tự cập nhật sau khoảng 10 phút.
- Giới hạn: 20 tin mỗi cuộc chat trong 10 phút, 500 câu trả lời mỗi ngày.
- Nhân viên trả lời hoặc mở cuộc chat thì bot im. Đánh dấu đã giải quyết thì lần sau bot tiếp.
