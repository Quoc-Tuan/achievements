import { defineConfig } from 'astro/config';

// GitHub Pages (trang dự án) phục vụ ở /<tên-repo>/. Workflow truyền SITE_BASE và SITE_URL
// (từ actions/configure-pages); chạy cục bộ thì mặc định ở gốc.
export default defineConfig({
  output: 'static',
  base: process.env.SITE_BASE || '/',
  site: process.env.SITE_URL || undefined,
  devToolbar: { enabled: false },
});
