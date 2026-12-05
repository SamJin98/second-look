import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { inject } from '@vercel/analytics'
import './index.css'
import App from './App.tsx'
import { boot } from './app/boot'

boot()

/* Vercel Web Analytics: page views only, no cookies, and never a photo. Only on the deployed site: a local build
   has no /_vercel/insights to load the script from. */
if (import.meta.env.PROD && !/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) inject()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
