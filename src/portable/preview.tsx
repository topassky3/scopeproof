import {createRoot} from 'react-dom/client';
import {PortableGate} from './PortableWorkspace';
// A separate local-only preview; never grants Jira authorization.
createRoot(document.getElementById('root')!).render(import.meta.env.DEV&&window.location.pathname==='/portable-preview.html'?<PortableGate preview/>:<main>Local preview unavailable.</main>);
