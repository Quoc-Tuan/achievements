/** Thêm tiền tố base của site (vd. "/achievements") vào đường dẫn tuyệt đối trong public/. */
export const withBase = (path: string): string => import.meta.env.BASE_URL.replace(/\/$/, '') + path;
