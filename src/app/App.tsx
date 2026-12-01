import { strings } from '../config/content/strings.uk';

export function App() {
  return (
    <main className="app-placeholder">
      <h1>{strings.game.title}</h1>
      <p className="tagline">{strings.game.tagline}</p>
      <p className="notice">{strings.app.stageNotice}</p>
    </main>
  );
}
