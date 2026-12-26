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

## Vận hành

- Sao lưu volume `pg` và `storage` hằng ngày.
- Bot chỉ đọc nội dung đã đăng, tự cập nhật sau khoảng 10 phút.
- Giới hạn: 20 tin mỗi cuộc chat trong 10 phút, 500 câu trả lời mỗi ngày.
- Nhân viên trả lời hoặc mở cuộc chat thì bot im. Đánh dấu đã giải quyết thì lần sau bot tiếp.
