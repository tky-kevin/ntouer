import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/noto-sans-tc/400.css';
import '@fontsource/noto-sans-tc/700.css';
import './design-system/tokens.css';
import './styles.css';
import './design-system/surfaces.css';
import './design-system/controls.css';
import { trackInputMethod } from './design-system/interaction';
import './design-system/motion.css';
import './design-system/patterns.css';
trackInputMethod();
import { Bootstrap } from './Bootstrap';
createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Bootstrap />
  </React.StrictMode>,
);
