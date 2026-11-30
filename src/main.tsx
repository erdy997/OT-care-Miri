import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
import { consumeClinicLink } from '@/services/clinicLink';
import { signIn } from '@/services/auth';
import { isSupabaseConfigured } from '@/lib/supabase';

async function start() {
  // A clinic link signs the device in to the shared unit account automatically.
  const access = isSupabaseConfigured ? consumeClinicLink() : null;
  if (access) {
    try {
      await signIn(access.email, access.password);
    } catch {
      // Password changed or link damaged: fall through to the normal login page.
    }
  }
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

void start();
