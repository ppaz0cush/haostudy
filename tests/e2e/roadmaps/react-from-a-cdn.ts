import * as React from 'react';
import { createRoot } from 'react-dom/client';

/** What a page gets that asks a CDN for React: two names for everybody. */
Object.assign(window, { React, ReactDOM: { createRoot } });
