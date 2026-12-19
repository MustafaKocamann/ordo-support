import { NavLink, Navigate, Route, Routes, useMatch } from "react-router-dom";
import { ComingSoon } from "./pages/ComingSoon";
import { ArticlePage } from "./pages/ArticlePage";
import { KnowledgeBasePage } from "./pages/KnowledgeBasePage";
import { DashboardPage } from "./pages/DashboardPage";
import { SatisfactionPage } from "./pages/SatisfactionPage";
import { TicketDetailPage } from "./pages/TicketDetailPage";
import { TicketListPage } from "./pages/TicketListPage";

// One line per screen, so each feature adds its own route and nav entry.
const NAV = [
  { to: "/tickets", label: "Tickets", icon: "M4 7a2 2 0 012-2h12a2 2 0 012 2v2a2 2 0 000 4v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2a2 2 0 000-4V7z" },
  { to: "/knowledge-base", label: "Knowledge base", icon: "M5 4h10a3 3 0 013 3v13H8a3 3 0 01-3-3V4zm3 4h7m-7 4h7" },
  { to: "/dashboard", label: "Dashboard", icon: "M5 20V10m7 10V4m7 16v-7" },
];

export default function App() {
  // The satisfaction page is for customers, so it has no team navigation.
  if (useMatch("/satisfaction/:id")) {
    return (
      <Routes>
        <Route path="/satisfaction/:id" element={<SatisfactionPage />} />
      </Routes>
    );
  }
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 32 32" width="28" height="28">
              <rect width="32" height="32" rx="8" fill="#06D6A0" />
              <path d="M9 17l5 5 9-12" stroke="#073B4C" strokeWidth="3.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
          <span className="brand-name">
            Accountable
            <span className="brand-product">Support</span>
          </span>
        </div>
        <nav aria-label="Main">
          {NAV.map((item) => (
            <NavLink key={item.to} to={item.to} className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}>
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d={item.icon} />
              </svg>
              {item.label}
            </NavLink>
          ))}
        </nav>
        <p className="sidebar-foot">Support team of four</p>
      </aside>
      <main className="content">
        <Routes>
          <Route path="/" element={<Navigate to="/tickets" replace />} />
          <Route path="/tickets" element={<TicketListPage />} />
          <Route path="/tickets/:id" element={<TicketDetailPage />} />
          <Route path="/knowledge-base" element={<KnowledgeBasePage />} />
          <Route path="/knowledge-base/:id" element={<ArticlePage />} />
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="*" element={<ComingSoon title="Page not found" />} />
        </Routes>
      </main>
    </div>
  );
}
