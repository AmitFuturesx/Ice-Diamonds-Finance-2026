import {StrictMode, lazy, Suspense} from 'react';
import {createRoot} from 'react-dom/client';
import './index.css';

// Two separate apps in one site: the finance system, and a courier's personal page (/c/<token>).
// Each loads only its own code, so the courier's page opens fast on a phone.
const App = lazy(() => import('./App.tsx'));
const CourierPage = lazy(() => import('./courier/CourierPage.jsx'));

const courierToken = (window.location.pathname.match(/^\/c\/([A-Za-z0-9_-]{1,128})\/?$/) || [])[1];

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Suspense fallback={null}>
      {/* a courier's personal page: /c/<token>, no login, nothing from the finance system */}
      {courierToken ? <CourierPage token={courierToken} /> : <App />}
    </Suspense>
  </StrictMode>,
);
