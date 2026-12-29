import React from 'react';
import { createRoot } from 'react-dom/client';
import { WebGLErrorBoundary } from './components/WebGLErrorBoundary.jsx';
import App from './App.jsx';
import './styles.css';
// StrictMode omitted: React 18 double-invokes effects in dev, creating two
// WebGLRenderer contexts. See https://react.dev/reference/react/StrictMode
const rootEl=document.getElementById('root');
createRoot(rootEl).render(<WebGLErrorBoundary><App/></WebGLErrorBoundary>);
