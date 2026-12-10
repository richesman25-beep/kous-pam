import { renderToString } from 'react-dom/server';
import { App } from './App';
import type { Language } from './content';

export function renderHome(language: Language) {
  return renderToString(<App language={language} />);
}
