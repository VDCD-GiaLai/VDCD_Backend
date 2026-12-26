/** Không ghi khóa bí mật trong đường dẫn (webhook chatbot) vào log */
export const safeUrl = (url: string) =>
  url.replace(/([?&]token=)[^&]*/g, '$1***');
