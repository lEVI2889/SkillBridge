import { Link, NavLink, Route, Routes } from "react-router-dom";
import TokenSetup from "./components/TokenSetup";
import CoursesPage from "./pages/instructor/CoursesPage";
import TracksPage from "./pages/instructor/TracksPage";
import CouponsPage from "./pages/instructor/CouponsPage";
import ApprovalsPage from "./pages/admin/ApprovalsPage";
import CheckoutPage from "./pages/CheckoutPage";
import PaymentResultPage from "./pages/PaymentResultPage";
import EnrollmentsPage from "./pages/learner/EnrollmentsPage";
import PaymentsPage from "./pages/learner/PaymentsPage";

const links = [
  ["/instructor/courses", "Courses"],
  ["/instructor/tracks", "Career tracks"],
  ["/instructor/coupons", "Coupons"],
  ["/admin/approvals", "Admin approvals"],
  ["/checkout", "Checkout"],
  ["/learner/enrollments", "Enrollments"],
  ["/learner/payments", "Payment history"],
];

export default function App() {
  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between">
            <Link to="/" className="flex items-center gap-2">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-indigo-600 text-lg font-black text-white">S</span>
              <span><span className="block font-black leading-5">SkillBridge</span><span className="text-xs text-slate-500">Learn · grow · get hired</span></span>
            </Link>
            <span className="hidden rounded-full bg-indigo-50 px-3 py-1 text-xs font-bold text-indigo-700 sm:inline">Member 3 workspace</span>
          </div>
          <nav className="flex gap-2 overflow-x-auto pb-1">
            {links.map(([to, label]) => <NavLink key={to} to={to} className={({ isActive }) => `whitespace-nowrap rounded-lg px-3 py-2 text-sm font-semibold ${isActive ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}>{label}</NavLink>)}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-7xl space-y-5 px-4 py-8 sm:px-6 lg:px-8">
        <TokenSetup />
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/instructor/courses" element={<CoursesPage />} />
          <Route path="/instructor/tracks" element={<TracksPage />} />
          <Route path="/instructor/coupons" element={<CouponsPage />} />
          <Route path="/admin/approvals" element={<ApprovalsPage />} />
          <Route path="/checkout" element={<CheckoutPage />} />
          <Route path="/payment/:status" element={<PaymentResultPage />} />
          <Route path="/learner/enrollments" element={<EnrollmentsPage />} />
          <Route path="/learner/payments" element={<PaymentsPage />} />
          <Route path="*" element={<Home />} />
        </Routes>
        <footer className="pt-6 text-center text-xs text-slate-400">SkillBridge · BDT · SSLCommerz sandbox integration</footer>
      </main>
    </div>
  );
}

function Home() {
  return (
    <section className="overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-700 via-indigo-600 to-violet-600 p-7 text-white sm:p-10">
      <p className="text-sm font-bold uppercase tracking-[0.2em] text-indigo-200">Instructor · learner · admin</p>
      <h1 className="mt-4 max-w-3xl text-3xl font-black leading-tight sm:text-5xl">Turn practical skills into career momentum.</h1>
      <p className="mt-4 max-w-2xl text-indigo-100">Create and approve courses, bundle learning into career tracks, and handle secure BDT purchases, enrollments, coupons, and receipts.</p>
      <div className="mt-7 flex flex-wrap gap-3">
        <Link className="btn rounded-xl bg-white text-indigo-700 hover:bg-indigo-50" to="/instructor/courses">Manage courses</Link>
        <Link className="btn rounded-xl border border-white/40 text-white hover:bg-white/10" to="/checkout">Start checkout</Link>
      </div>
    </section>
  );
}
