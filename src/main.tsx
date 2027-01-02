import { render } from '@solidjs/web';
import { App } from './App';
import './styles/tokens.css';
import './styles/editor.css';

const appRoot = document.querySelector<HTMLDivElement>('#app');
if (!appRoot) {
  throw new Error('Root element #app not found');
}

render(() => <App />, appRoot);
