import { useEffect, useState } from "react";
import { Routes, Route, Navigate, useLocation, useMatch } from "react-router-dom";
import { TopBar } from "./TopBar";
import { HomeView } from "./HomeView";
import { ProductView } from "./ProductView";
import { OpportunitiesView } from "./OpportunitiesView";
import { PresentView } from "./PresentView";
import { MeetingsView } from "./MeetingsView";
import { TasksView } from "./TasksView";
import { CompetitorWatchView } from "./CompetitorWatchView";
import { AnalyticsView } from "./AnalyticsView";
import { ClaudeStatusBanner } from "./ClaudeStatus";
import { WelcomeView } from "./WelcomeView";
import { ContextView } from "./ContextView";
import { FeedbackView } from "./FeedbackView";

export function App() {
  // Present mode is full-screen; everything else gets the menu bar.
  const presenting = useMatch("/product/:slug/present");
  const welcome = useLocation().pathname === "/welcome";
  // Until the workspace has a lapis.yml, every route leads to onboarding. A
  // broken lapis.yml does not: the app runs on defaults and the Context page
  // shows the error.
  const [hasContext, setHasContext] = useState<boolean | null>(null);
  useEffect(() => {
    fetch("/api/context/status")
      .then((r) => (r.ok ? r.json() : { exists: true }))
      .then((d: { exists?: boolean }) => setHasContext(d.exists !== false))
      // Server unreachable: show the app; its own views report the error.
      .catch(() => setHasContext(true));
  }, []);

  if (hasContext === null) return <div className="app-loading" aria-busy="true" />;
  if (!hasContext && !welcome) return <Navigate to="/welcome" replace />;

  const chrome = !presenting && !welcome;
  return (
    <>
    {chrome ? <TopBar /> : null}
    {chrome ? <ClaudeStatusBanner /> : null}
    <Routes>
      <Route path="/" element={<HomeView />} />
      <Route path="/welcome" element={<WelcomeView />} />
      <Route path="/product" element={<OpportunitiesView />} />
      <Route path="/product/:slug/present" element={<PresentView />} />
      <Route path="/product/:slug" element={<ProductView />} />
      <Route path="/feedback" element={<FeedbackView />} />
      <Route path="/meetings" element={<MeetingsView />} />
      <Route path="/meetings/:id" element={<MeetingsView />} />
      <Route path="/tasks" element={<TasksView />} />
      <Route path="/tasks/:id" element={<TasksView />} />
      <Route path="/competitor-watch" element={<CompetitorWatchView />} />
      <Route path="/competitor-watch/:domain" element={<CompetitorWatchView />} />
      <Route path="/context" element={<ContextView />} />
      <Route path="/analytics" element={<AnalyticsView />} />
      <Route path="/analytics/:slug" element={<AnalyticsView />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </>
  );
}
