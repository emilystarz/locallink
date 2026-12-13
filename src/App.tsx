import { HashRouter, Route, Routes } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Header from './components/Header';
import { AppProvider, useStore } from './lib/store';
import Explore from './pages/Explore';
import Discover from './pages/Discover';
import Remote from './pages/Remote';
import Community from './pages/Community';
import OrganizationPage from './pages/OrganizationPage';
import ResourcePage from './pages/ResourcePage';
import Missing from './pages/Missing';
import NeedPage from './pages/NeedPage';
import Contribute from './pages/Contribute';
import Admin from './pages/Admin';
import About from './pages/About';
import Sources from './pages/Sources';

function Banner() {
  const { t } = useTranslation();
  const { mode, reload } = useStore();
  if (mode === 'offline') return <div className="banner">{t('banner.offline')}</div>;
  if (mode === 'fallback')
    return (
      <div className="banner banner--warn">
        {t('banner.fallback')}{' '}
        <button type="button" className="link-btn" onClick={() => void reload()}>{t('banner.retry')}</button>
      </div>
    );
  return null;
}

function NotFound() {
  const { t } = useTranslation();
  return (
    <div className="page page--narrow">
      <p>{t('common.notFoundPage')}</p>
      <a className="btn" href="#/">{t('common.goHome')}</a>
    </div>
  );
}

export default function App() {
  // HashRouter keeps every page working on GitHub Pages, including refreshes and shared links.
  return (
    <AppProvider>
      <HashRouter>
        <Header />
        <Banner />
        <main id="main" className="main">
          <Routes>
            <Route path="/" element={<Explore />} />
            <Route path="/discover" element={<Discover />} />
            <Route path="/remote" element={<Remote />} />
            <Route path="/community" element={<Community />} />
            <Route path="/org/:id" element={<OrganizationPage />} />
            <Route path="/resource/:id" element={<ResourcePage />} />
            <Route path="/missing" element={<Missing />} />
            <Route path="/needs/:id" element={<NeedPage />} />
            <Route path="/contribute" element={<Contribute />} />
            <Route path="/admin" element={<Admin />} />
            <Route path="/about" element={<About />} />
            <Route path="/sources" element={<Sources />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </main>
      </HashRouter>
    </AppProvider>
  );
}
