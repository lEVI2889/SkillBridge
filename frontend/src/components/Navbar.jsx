import { useEffect, useState } from 'react';
import { GraduationCap, LogOut, Menu, Moon, Sparkles, Sun, X } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';

export function HomepageNavbar({
  isDark,
  onToggleTheme,
  reduceMotion,
  onToggleMotion,
  authUser,
  onOpenRoleModal,
  onJumpToSection,
}) {
  const [isScrolled, setIsScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    const handleScroll = () => {
      const hero = document.getElementById('hero');
      const threshold = hero ? Math.max(120, hero.offsetHeight - 96) : 320;
      setIsScrolled(window.scrollY > threshold);
    };

    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const handleLinkClick = (sectionId) => {
    setMobileMenuOpen(false);
    onJumpToSection(sectionId);
  };

  const headerSurfaceClasses = isScrolled
    ? 'bg-light-surface/95 dark:bg-dark-surface/95 text-light-on-surface dark:text-dark-on-surface border-b border-light-outline-variant dark:border-dark-outline-variant backdrop-blur-sm'
    : 'bg-transparent text-light-on-primary';

  return (
    <header
      className={`fixed top-0 left-0 right-0 z-50 transition-colors duration-theme-switch ${headerSurfaceClasses}`}
    >
      {/* Desktop Header */}
      <div className="hidden md:flex max-w-[1200px] mx-auto px-6 h-20 items-center justify-between gap-4">
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            handleLinkClick('top');
          }}
          className="flex items-center gap-2.5 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-teal rounded"
        >
          <span className="inline-flex items-center justify-center w-9 h-9 rounded bg-electric-teal text-light-on-secondary">
            <GraduationCap className="w-5 h-5" aria-hidden="true" />
          </span>
          <span className="font-headline text-title-lg tracking-tight">SkillBridge</span>
        </a>

        <nav
          aria-label="Primary"
          className="flex items-center gap-4 lg:gap-5 min-w-0 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <a
            href="#jobs"
            onClick={(e) => {
              e.preventDefault();
              handleLinkClick('jobs');
            }}
            className="whitespace-nowrap font-label text-label-lg hover:text-coral-accent transition-colors duration-state-change"
          >
            Jobs
          </a>
          <a
            href="#courses"
            onClick={(e) => {
              e.preventDefault();
              handleLinkClick('courses');
            }}
            className="whitespace-nowrap font-label text-label-lg hover:text-coral-accent transition-colors duration-state-change"
          >
            Courses
          </a>
          <a
            href="#community"
            onClick={(e) => {
              e.preventDefault();
              handleLinkClick('community');
            }}
            className="whitespace-nowrap font-label text-label-lg hover:text-coral-accent transition-colors duration-state-change"
          >
            Community
          </a>
          <Link
            to="/jobs"
            className="whitespace-nowrap font-label text-label-lg text-coral-accent hover:underline transition-colors duration-state-change"
          >
            Browse Jobs
          </Link>
          <Link
            to="/courses"
            className="whitespace-nowrap font-label text-label-lg text-coral-accent hover:underline transition-colors duration-state-change"
          >
            Course Catalog
          </Link>
          <Link
            to="/recruiter/jobs"
            className="whitespace-nowrap font-label text-label-lg text-coral-accent hover:underline transition-colors duration-state-change"
          >
            Recruiter Workspace
          </Link>
          {authUser?.role === 'recruiter' && (
            <Link
              to="/recruiter/candidates"
              className="whitespace-nowrap font-label text-label-lg text-coral-accent hover:underline transition-colors duration-state-change"
            >
              Talent Pipeline
            </Link>
          )}
          <Link
            to="/cv"
            className="whitespace-nowrap font-label text-label-lg text-coral-accent hover:underline transition-colors duration-state-change"
          >
            CV Manager
          </Link>
          <Link
            to="/forum"
            className="whitespace-nowrap font-label text-label-lg text-coral-accent hover:underline transition-colors duration-state-change"
          >
            Forum
          </Link>
          <Link
            to="/mentorship"
            className="whitespace-nowrap font-label text-label-lg text-coral-accent hover:underline transition-colors duration-state-change"
          >
            Mentorship
          </Link>
          {authUser?.role === 'learner' && (
            <Link
              to="/skill-gap"
              className="whitespace-nowrap font-label text-label-lg text-coral-accent hover:underline transition-colors duration-state-change"
            >
              Skill Gap
            </Link>
          )}
          <Link
            to="/verify"
            className="whitespace-nowrap font-label text-label-lg text-coral-accent hover:underline transition-colors duration-state-change"
          >
            Verify
          </Link>
          {authUser && (
            <Link
              to="/profile"
              className="whitespace-nowrap font-label text-label-lg text-coral-accent hover:underline transition-colors duration-state-change"
            >
              Profile
            </Link>
          )}
          {authUser?.role === 'admin' && (
            <Link
              to="/admin/reports"
              className="whitespace-nowrap font-label text-label-lg text-coral-accent hover:underline transition-colors duration-state-change"
            >
              Reports
            </Link>
          )}
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onToggleMotion}
            aria-pressed={reduceMotion}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-light-outline-variant/40 text-label-md font-label transition-colors duration-state-change hover:bg-light-surface-container-lowest/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-teal"
          >
            <Sparkles className="w-4 h-4" aria-hidden="true" />
            <span>{reduceMotion ? 'Motion: Reduced' : 'Motion: On'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Toggle light and dark theme"
            className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-light-outline-variant/40 transition-colors duration-state-change hover:bg-light-surface-container-lowest/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-teal"
          >
            {isDark ? (
              <Sun className="w-[18px] h-[18px]" aria-hidden="true" />
            ) : (
              <Moon className="w-[18px] h-[18px]" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={onOpenRoleModal}
            className="px-4 py-2 rounded font-label text-label-lg transition-colors duration-state-change hover:bg-light-surface-container-lowest/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-teal"
          >
            {authUser ? authUser.name.split(' ')[0] : 'Sign in'}
          </button>

          <button
            type="button"
            onClick={() => (authUser?.role === 'recruiter' ? navigate('/recruiter/jobs') : onOpenRoleModal())}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-lg transition-colors duration-state-change hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-teal"
          >
            <span>{authUser?.role === 'recruiter' ? 'Manage Jobs' : 'Get Started'}</span>
          </button>
        </div>
      </div>

      {/* Mobile Header */}
      <div className="md:hidden">
        <div className="px-4 h-16 flex items-center justify-between">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              handleLinkClick('top');
            }}
            className="flex items-center gap-2"
          >
            <span className="inline-flex items-center justify-center w-8 h-8 rounded bg-electric-teal text-light-on-secondary">
              <GraduationCap className="w-[18px] h-[18px]" aria-hidden="true" />
            </span>
            <span className="font-headline text-title-lg">SkillBridge</span>
          </a>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Toggle theme"
              className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-light-outline-variant/40"
            >
              {isDark ? (
                <Sun className="w-[18px] h-[18px]" aria-hidden="true" />
              ) : (
                <Moon className="w-[18px] h-[18px]" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-expanded={mobileMenuOpen}
              aria-label="Open navigation menu"
              className="inline-flex items-center justify-center w-9 h-9 rounded border border-light-outline-variant/40"
            >
              {mobileMenuOpen ? (
                <X className="w-5 h-5" aria-hidden="true" />
              ) : (
                <Menu className="w-5 h-5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="px-4 pb-4 pt-2 bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface border-t border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-3">
            <a
              href="#jobs"
              onClick={(e) => {
                e.preventDefault();
                handleLinkClick('jobs');
              }}
              className="py-1 font-label text-label-lg"
            >
              Jobs
            </a>
            <a
              href="#courses"
              onClick={(e) => {
                e.preventDefault();
                handleLinkClick('courses');
              }}
              className="py-1 font-label text-label-lg"
            >
              Courses
            </a>
            <a
              href="#community"
              onClick={(e) => {
                e.preventDefault();
                handleLinkClick('community');
              }}
              className="py-1 font-label text-label-lg"
            >
              Community
            </a>
            <Link
              to="/jobs"
              onClick={() => setMobileMenuOpen(false)}
              className="py-1 font-label text-label-lg text-coral-accent"
            >
              Browse Jobs
            </Link>
            <Link
              to="/courses"
              onClick={() => setMobileMenuOpen(false)}
              className="py-1 font-label text-label-lg text-coral-accent"
            >
              Course Catalog
            </Link>
            <Link
              to="/recruiter/jobs"
              onClick={() => setMobileMenuOpen(false)}
              className="py-1 font-label text-label-lg text-coral-accent"
            >
              Recruiter Workspace
            </Link>
            {authUser?.role === 'recruiter' && (
              <Link
                to="/recruiter/candidates"
                onClick={() => setMobileMenuOpen(false)}
                className="py-1 font-label text-label-lg text-coral-accent"
              >
                Talent Pipeline
              </Link>
            )}
            <Link
              to="/cv"
              onClick={() => setMobileMenuOpen(false)}
              className="py-1 font-label text-label-lg text-coral-accent"
            >
              CV Manager
            </Link>
            <Link
              to="/forum"
              onClick={() => setMobileMenuOpen(false)}
              className="py-1 font-label text-label-lg text-coral-accent"
            >
              Forum
            </Link>
            <Link
              to="/mentorship"
              onClick={() => setMobileMenuOpen(false)}
              className="py-1 font-label text-label-lg text-coral-accent"
            >
              Mentorship
            </Link>
            {authUser?.role === 'learner' && (
              <Link
                to="/skill-gap"
                onClick={() => setMobileMenuOpen(false)}
                className="py-1 font-label text-label-lg text-coral-accent"
              >
                Skill Gap
              </Link>
            )}
            <Link
              to="/verify"
              onClick={() => setMobileMenuOpen(false)}
              className="py-1 font-label text-label-lg text-coral-accent"
            >
              Verify Certificate
            </Link>
            {authUser && (
              <Link
                to="/profile"
                onClick={() => setMobileMenuOpen(false)}
                className="py-1 font-label text-label-lg text-coral-accent"
              >
                My Profile
              </Link>
            )}
            {authUser?.role === 'admin' && (
              <Link
                to="/admin/reports"
                onClick={() => setMobileMenuOpen(false)}
                className="py-1 font-label text-label-lg text-coral-accent"
              >
                Reports
              </Link>
            )}
            <button
              type="button"
              onClick={onToggleMotion}
              className="inline-flex items-center justify-between py-1.5 font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant"
            >
              <span>Motion</span>
              <span>{reduceMotion ? 'Reduced' : 'On'}</span>
            </button>
            <div className="pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenRoleModal();
                }}
                className="flex-1 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-lg text-center"
              >
                {authUser ? authUser.name.split(' ')[0] : 'Sign in'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  if (authUser?.role === 'recruiter') {
                    navigate('/recruiter/jobs');
                  } else {
                    onOpenRoleModal();
                  }
                }}
                className="flex-1 py-2 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-lg text-center"
              >
                {authUser?.role === 'recruiter' ? 'Manage Jobs' : 'Get Started'}
              </button>
            </div>
          </div>
        )}
      </div>
    </header>
  );
}

const BASE_WORKSPACE_TABS = [
  { to: '/jobs', label: 'Jobs', mobileLabel: 'Jobs', status: 'live' },
  { to: '/recruiter/jobs', label: 'Job Posts', mobileLabel: 'Job Posts', status: 'live' },
  { to: '/cv', label: 'CV Management', mobileLabel: 'CVs', status: 'live' },
  { to: '/courses', label: 'Courses', mobileLabel: 'Courses', status: 'live' },
  { to: '/tracks', label: 'Tracks', mobileLabel: 'Tracks', status: 'live' },
  { to: '/forum', label: 'Forum', mobileLabel: 'Forum', status: 'live' },
  { to: '/mentorship', label: 'Mentorship', mobileLabel: 'Mentors', status: 'live' },
  { to: '/verify', label: 'Verify', mobileLabel: 'Verify', status: 'live' },
];

function getWorkspaceTabs(authUser) {
  const tabs = [...BASE_WORKSPACE_TABS];
  if (authUser?.role === 'recruiter') {
    tabs.push({
      to: '/recruiter/candidates',
      label: 'Talent Pipeline',
      mobileLabel: 'Talent',
      status: 'live',
    });
  }
  if (authUser?.role === 'instructor') {
    tabs.push(
      {
        to: '/instructor/courses',
        label: 'Course Studio',
        mobileLabel: 'Studio',
        status: 'live',
      },
      {
        to: '/instructor/tracks',
        label: 'Track Studio',
        mobileLabel: 'My Tracks',
        status: 'live',
      },
      {
        to: '/instructor/coupons',
        label: 'Coupons',
        mobileLabel: 'Coupons',
        status: 'live',
      },
      {
        to: '/instructor/sales',
        label: 'Sales',
        mobileLabel: 'Sales',
        status: 'live',
      },
      {
        to: '/instructor/outcomes',
        label: 'Outcomes',
        mobileLabel: 'Outcomes',
        status: 'live',
      },
      {
        to: '/instructor/earnings',
        label: 'Earnings',
        mobileLabel: 'Earnings',
        status: 'live',
      },
      {
        to: '/instructor/payouts',
        label: 'Payouts',
        mobileLabel: 'Payouts',
        status: 'live',
      },
    );
  } else if (authUser?.role === 'admin') {
    tabs.push(
      {
        to: '/admin/courses/approvals',
        label: 'Approvals',
        mobileLabel: 'Approvals',
        status: 'live',
      },
      {
        to: '/admin/reports',
        label: 'Reports',
        mobileLabel: 'Reports',
        status: 'live',
      },
      {
        to: '/admin/payments',
        label: 'Payments',
        mobileLabel: 'Payments',
        status: 'live',
      },
      {
        to: '/admin/outcomes',
        label: 'Outcomes',
        mobileLabel: 'Outcomes',
        status: 'live',
      },
      {
        to: '/admin/payouts',
        label: 'Payouts',
        mobileLabel: 'Payouts',
        status: 'live',
      },
      {
        to: '/admin/coupons',
        label: 'Coupons',
        mobileLabel: 'Coupons',
        status: 'live',
      },
    );
  } else if (authUser?.role === 'learner') {
    tabs.push(
      {
        to: '/skill-gap',
        label: 'Skill Gap',
        mobileLabel: 'Skill Gap',
        status: 'live',
      },
      {
        to: '/my-learning',
        label: 'My Learning',
        mobileLabel: 'Learning',
        status: 'live',
      },
      {
        to: '/premium',
        label: 'Premium',
        mobileLabel: 'Premium',
        status: 'live',
      },
      {
        to: '/payments',
        label: 'Payments',
        mobileLabel: 'Payments',
        status: 'live',
      }
    );
  }
  if (authUser) {
    tabs.push({
      to: '/profile',
      label: 'Profile',
      mobileLabel: 'Profile',
      status: 'live',
    });
  }
  return tabs;
}

function isTabActive(pathname, tabTo) {
  if (tabTo === '/forum') {
    return pathname === '/forum' || pathname.startsWith('/forum/');
  }
  if (tabTo === '/mentorship') {
    return pathname === '/mentorship' || pathname.startsWith('/mentorship/');
  }
  if (tabTo === '/courses') {
    return pathname === '/courses' || pathname.startsWith('/courses/');
  }
  if (tabTo === '/tracks') {
    return pathname === '/tracks' || pathname.startsWith('/tracks/');
  }
  if (tabTo === '/verify') {
    return pathname === '/verify' || pathname.startsWith('/verify/');
  }
  if (tabTo === '/profile') {
    return pathname === '/profile' || pathname.startsWith('/profile/');
  }
  if (tabTo === '/instructor/courses') {
    return pathname === '/instructor/courses' || pathname.startsWith('/instructor/courses/');
  }
  if (tabTo === '/instructor/tracks') {
    return pathname === '/instructor/tracks' || pathname.startsWith('/instructor/tracks/');
  }
  if (tabTo === '/instructor/coupons') {
    return pathname === '/instructor/coupons' || pathname.startsWith('/instructor/coupons/');
  }
  if (tabTo === '/instructor/sales') {
    return pathname === '/instructor/sales' || pathname.startsWith('/instructor/sales/');
  }
  if (tabTo === '/instructor/outcomes') {
    return pathname === '/instructor/outcomes' || pathname.startsWith('/instructor/outcomes/');
  }
  if (tabTo === '/instructor/earnings') {
    return pathname === '/instructor/earnings' || pathname.startsWith('/instructor/earnings/');
  }
  if (tabTo === '/instructor/payouts') {
    return pathname === '/instructor/payouts' || pathname.startsWith('/instructor/payouts/');
  }
  if (tabTo === '/payments') {
    return pathname === '/payments' || pathname.startsWith('/payment/');
  }
  if (tabTo === '/premium') {
    return pathname === '/premium';
  }
  if (tabTo === '/admin/courses/approvals') {
    return pathname.startsWith('/admin/courses');
  }
  if (tabTo === '/admin/reports') {
    return pathname === '/admin/reports' || pathname.startsWith('/admin/reports/');
  }
  if (tabTo === '/admin/payments') {
    return pathname === '/admin/payments' || pathname.startsWith('/admin/payments/');
  }
  if (tabTo === '/admin/outcomes') {
    return pathname === '/admin/outcomes' || pathname.startsWith('/admin/outcomes/');
  }
  if (tabTo === '/admin/payouts') {
    return pathname === '/admin/payouts' || pathname.startsWith('/admin/payouts/');
  }
  if (tabTo === '/admin/coupons') {
    return pathname === '/admin/coupons' || pathname.startsWith('/admin/coupons/');
  }
  if (tabTo === '/skill-gap') {
    return pathname === '/skill-gap' || pathname.startsWith('/skills/');
  }
  return pathname === tabTo;
}

export function WorkspaceNavbar({
  isDark,
  onToggleTheme,
  authUser,
  devPersonas,
  onSelectPersona,
  onSignOut,
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const workspaceTabs = getWorkspaceTabs(authUser);

  function handlePersonaChange(e) {
    const value = e.target.value;
    if (!value) {
      onSignOut();
      return;
    }
    onSelectPersona(value);
  }

  return (
    <header className="sticky top-0 z-40 bg-light-surface dark:bg-dark-surface border-b border-light-outline-variant dark:border-dark-outline-variant transition-colors duration-theme-switch">
      {/* Desktop Workspace Header */}
      <div className="hidden md:flex flex-col max-w-[1200px] mx-auto px-6">
        <div className="h-14 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="flex items-center gap-2.5 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-teal rounded"
          >
            <span className="inline-flex items-center justify-center w-8 h-8 rounded bg-electric-teal text-light-on-secondary">
              <GraduationCap className="w-[18px] h-[18px]" aria-hidden="true" />
            </span>
            <span className="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface">
              SkillBridge
            </span>
          </button>

          <div className="flex items-center gap-2.5 shrink-0">
            {devPersonas.length > 0 && (
              <>
                <label
                  htmlFor="desktop-dev-persona-switcher"
                  className="hidden lg:inline font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant uppercase tracking-wide"
                >
                  Dev Auth
                </label>
                <select
                  id="desktop-dev-persona-switcher"
                  aria-label="Dev auth sign-in switcher"
                  value={authUser?.id || ''}
                  onChange={handlePersonaChange}
                  className="max-w-[260px] truncate rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-label text-label-md px-3 py-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-teal"
                >
                  <option value="">Signed out (select persona)</option>
                  {devPersonas.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.role})
                    </option>
                  ))}
                </select>
              </>
            )}

            {authUser && (
              <button
                type="button"
                onClick={onSignOut}
                aria-label="Sign out"
                title="Sign out"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant hover:text-light-on-surface font-label text-label-md"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden lg:inline">Sign out</span>
              </button>
            )}

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Toggle light and dark theme"
              className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface"
            >
              {isDark ? (
                <Sun className="w-[18px] h-[18px]" aria-hidden="true" />
              ) : (
                <Moon className="w-[18px] h-[18px]" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        <nav
          aria-label="Workspace navigation"
          className="flex flex-wrap items-center gap-1 py-2 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60"
        >
          {workspaceTabs.map((tab) => {
            const isActive = isTabActive(location.pathname, tab.to);
            return (
              <Link
                key={tab.to}
                to={tab.to}
                aria-current={isActive ? 'page' : undefined}
                className={
                  isActive
                    ? 'inline-flex items-center gap-1.5 whitespace-nowrap px-2.5 py-1 rounded bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container font-label text-label-md'
                    : 'inline-flex items-center gap-1.5 whitespace-nowrap px-2.5 py-1 rounded font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high'
                }
              >
                <span>{tab.label}</span>
                {tab.status === 'pending' && (
                  <span className="rounded px-1.5 py-0.5 text-[10px] uppercase bg-light-surface-container-high text-light-on-surface-variant">
                    Soon
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Mobile Workspace Header */}
      <div className="md:hidden">
        <div className="px-4 h-16 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="flex items-center gap-2"
          >
            <span className="inline-flex items-center justify-center w-8 h-8 rounded bg-electric-teal text-light-on-secondary">
              <GraduationCap className="w-[18px] h-[18px]" aria-hidden="true" />
            </span>
            <span className="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface">
              SkillBridge
            </span>
          </button>

          <div className="flex items-center gap-2">
            {devPersonas.length > 0 && (
              <select
                aria-label="Dev auth sign-in switcher"
                value={authUser?.id || ''}
                onChange={handlePersonaChange}
                className="max-w-[155px] truncate rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-label text-label-md px-2 py-1"
              >
                <option value="">Signed out</option>
                {devPersonas.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name.split(' ')[0]} ({p.role})
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Toggle light and dark theme"
              className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface"
            >
              {isDark ? (
                <Sun className="w-[18px] h-[18px]" aria-hidden="true" />
              ) : (
                <Moon className="w-[18px] h-[18px]" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        <nav aria-label="Workspace tabs" className="px-4 pb-2 flex items-center gap-2 overflow-x-auto">
          {workspaceTabs.map((tab) => {
            const isActive = isTabActive(location.pathname, tab.to);
            return (
              <Link
                key={tab.to}
                to={tab.to}
                aria-current={isActive ? 'page' : undefined}
                className={
                  isActive
                    ? 'px-3 py-1.5 rounded-full bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container font-label text-label-md whitespace-nowrap'
                    : 'px-3 py-1.5 rounded-full text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-md whitespace-nowrap'
                }
              >
                {tab.mobileLabel}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}