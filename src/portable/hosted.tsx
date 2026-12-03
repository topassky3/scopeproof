import {createRoot} from 'react-dom/client';
import {PortableGate} from './PortableWorkspace';
// No preview route, flag or original application fallback in hosted entry.
createRoot(document.getElementById('root')!).render(<PortableGate/>);
