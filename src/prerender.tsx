import { renderToString } from 'react-dom/server';
import { App } from './App';
import { AccountActions } from './components/AccountActions';
import type { Language } from './content';

export function renderHome(language: Language) {
  return renderToString(<App language={language} />);
}

export function renderAccountActions(language: Language) {
  return renderToString(<AccountActions language={language} />);
}
