import { cloneElement, useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { api } from '../portal/lib/api';

const dashboards = { patient: '/patient-dashboard', doctor: '/doctor-dashboard', admin: '/admin-dashboard', store_manager: '/store-dashboard' };
const loginPages = { patient: '/login', doctor: '/doctor-login', admin: '/admin-login', store_manager: '/store-login' };

export default function WebsiteSessionGuard({ role, children }) {
  const location = useLocation();
  const [session, setSession] = useState({ state: 'checking', user: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    api('/auth/me', { cache: 'no-store' }).then(({ user }) => {
      if (active) setSession({ state: 'ready', user });
    }).catch(() => {
      if (active) setSession({ state: 'error', user: null });
    });
    return () => { active = false; };
  }, [attempt]);

  if (session.state === 'checking') return <p role="status" className="p-8 text-center text-brand-navy">Checking your session…</p>;
  if (session.state === 'error') return (
    <div className="mx-auto max-w-md p-8 text-center">
      <p role="alert">We could not verify your session. Please try again.</p>
      <button type="button" onClick={() => { setSession({ state: 'checking', user: null }); setAttempt(value => value + 1); }} className="mt-4 rounded-xl bg-brand-navy px-5 py-3 text-white">Retry</button>
    </div>
  );
  if (!session.user) return <Navigate to={loginPages[role]} replace state={{ from: location.pathname }} />;
  const verifiedRole = String(session.user.role).toLowerCase();
  if (verifiedRole !== role) return <Navigate to={dashboards[verifiedRole] || '/login'} replace />;
  const cachedUser = children.props.user;
  const profile = cachedUser?.email === session.user.email ? cachedUser : {};
  return cloneElement(children, { user: { ...profile, ...session.user, role: verifiedRole } });
}
