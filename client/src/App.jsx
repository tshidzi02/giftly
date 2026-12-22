import { Routes, Route, Navigate, Outlet } from 'react-router-dom';
import { useAuth } from './context/AuthContext.jsx';
import ReceiverNav from './components/ReceiverNav.jsx';

import Home from './pages/Home.jsx';
import ReceiverLogin from './pages/ReceiverLogin.jsx';
import ReceiverRegister from './pages/ReceiverRegister.jsx';
import GifterLogin from './pages/GifterLogin.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Setup from './pages/Setup.jsx';
import ReceiverGifts from './pages/ReceiverGifts.jsx';
import GiftersManage from './pages/GiftersManage.jsx';
import ReceiverPreview from './pages/ReceiverPreview.jsx';
import GifterWelcome from './pages/GifterWelcome.jsx';
import GifterGifts from './pages/GifterGifts.jsx';
import Demo, { DemoBar } from './pages/Demo.jsx';

function Loading() {
  return <div className="center-screen"><div className="serif" style={{ fontSize: '1.5rem' }}>Loading…</div></div>;
}

// Only signed-in receivers (Firebase) reach the hidden workspace.
function ReceiverLayout() {
  const { receiver, loading } = useAuth();
  if (loading) return <Loading />;
  if (!receiver) return <Navigate to="/receiver/login" replace />;
  return (
    <div className="receiver-shell">
      <DemoBar />
      <ReceiverNav />
      <main className="receiver-main">
        <Outlet />
      </main>
    </div>
  );
}

// Only gifters with a remembered session reach the gifter area.
function GifterLayout() {
  const { gifter, loading } = useAuth();
  if (loading) return <Loading />;
  if (!gifter) return <Navigate to="/gifter/login" replace />;
  return <Outlet />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/receiver/login" element={<ReceiverLogin />} />
      <Route path="/receiver/register" element={<ReceiverRegister />} />
      <Route path="/gifter/login" element={<GifterLogin />} />
      <Route path="/demo" element={<Demo />} />

      {/* Receiver-only (hidden) workspace */}
      <Route path="/app" element={<ReceiverLayout />}>
        <Route index element={<Dashboard />} />
        <Route path="setup" element={<Setup />} />
        <Route path="gifts" element={<ReceiverGifts />} />
        <Route path="gifters" element={<GiftersManage />} />
        <Route path="preview" element={<ReceiverPreview />} />
      </Route>

      {/* Gifter area */}
      <Route path="/g" element={<GifterLayout />}>
        <Route index element={<GifterWelcome />} />
        <Route path="gifts" element={<GifterGifts />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}