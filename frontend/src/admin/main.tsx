import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Fallback } from '../components/Fallback';
import { Admin } from './Admin';
import './admin.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Fallback at="admin"><Admin /></Fallback>
  </StrictMode>,
);
