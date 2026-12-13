import { lazy, Suspense } from 'react';
import { HashRouter, Route, Routes } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Header from './components/Header';
import { AppProvider, useStore } from './lib/store';
import Explore from './pages/Explore';
const Discover = lazy(() => import('./pages/Discover'));
const Remote = lazy(() => import('./pages/Remote'));
const Community = lazy(() => import('./pages/Community'));
const OrganizationPage = lazy(() => import('./pages/OrganizationPage'));
const ResourcePage = lazy(() => import('./pages/ResourcePage'));
const Missing = lazy(() => import('./pages/Missing'));
const NeedPage = lazy(() => import('./pages/NeedPage'));
const Contribute = lazy(() => import('./pages/Contribute'));
const Admin = lazy(() => import('./pages/Admin'));
const About = lazy(() => import('./pages/About'));
const Sources = lazy(() => import('./pages/Sources'));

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
          <Suspense fallback={<div className="page page--narrow" aria-busy="true" />}>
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
          </Suspense>
        </main>
      </HashRouter>
    </AppProvider>
  );
}
