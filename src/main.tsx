import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import CourierPage from './courier/CourierPage.jsx';
import './index.css';

const courierToken = (window.location.pathname.match(/^\/c\/([A-Za-z0-9_-]{1,128})\/?$/) || [])[1];

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* a courier's personal page: /c/<token>, no login, nothing from the finance system */}
    {courierToken ? <CourierPage token={courierToken} /> : <App />}
  </StrictMode>,
);
