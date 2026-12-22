import { createRoot } from 'react-dom/client';
import RootRouter from './RootRouter.tsx';
import './index.css';

// تسجيل Service Worker في وضع الإنتاج فقط لتفادي مشاكل التخزين المؤقت أثناء التطوير
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // تجاهل أخطاء التسجيل بصمت إن كانت البيئة تمنع Service Workers
    });
  });
}

createRoot(document.getElementById('root')!).render(<RootRouter />);
