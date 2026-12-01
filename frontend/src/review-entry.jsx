import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import StopReview from './review-main.jsx';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <StopReview />
  </StrictMode>,
);
