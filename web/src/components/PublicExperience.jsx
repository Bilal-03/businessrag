import { lazy, Suspense, useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  FileText,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import ActionSuggestions from "./ActionSuggestions";
import {
  demoActions,
  demoBusiness,
  demoCitations,
  demoDocument,
  demoFindings,
} from "../data/serviceAgencyDemo";
import { startWorkflow, trackWorkflow } from "../lib/workflowTelemetry";
import "./PublicExperience.css";

const Workspace = lazy(() => import("../App"));
const CaseStudy = lazy(() => import("./ProductCaseStudy"));

function PublicHeader() {
  return (
    <header className="public-header">
      <a href="#home" aria-label="BizGuide home">
        <img src="/brand/bizguide-ai-logo-light-compact.svg" alt="BizGuide AI" />
      </a>
      <nav aria-label="Site navigation">
        <a href="#case-study">Product story</a>
        <a className="workflow-secondary" href="#workspace">
          Open workspace <ArrowUpRight size={15} />
        </a>
      </nav>
    </header>
  );
}

export function LandingPage() {
  return (
    <div className="public-site">
      <PublicHeader />
      <main id="main-content" className="public-main">
        <section className="public-hero">
          <div className="public-hero-copy">
            <p className="public-eyebrow">
              <span /> BUILT FOR YOUR NEXT BUSINESS STEP
            </p>
            <h1>
              Less document confusion.
              <br />
              <em>More forward motion.</em>
            </h1>
            <p className="public-description">
              Understand your business documents, see what supports the answer,
              and choose a practical next step.
            </p>
            <p className="public-audience">
              An AI workspace for first-time service-business founders in India.
            </p>
            <div className="workflow-button-row">
              <a className="workflow-primary" href="#demo">
                Explore demo <ArrowRight size={17} />
              </a>
              <a className="public-text-link" href="#workspace">
                Open your workspace <ArrowUpRight size={16} />
              </a>
            </div>
            <p className="public-caption">
              No account needed for the demo · Fictional business, real workflow
            </p>
          </div>
          <div
            className="hero-preview"
            aria-label="Example document to action workflow"
          >
            <div className="preview-top">
              <span className="preview-dot" />
              <span>NORTHSTAR STUDIO / SAMPLE WORKSPACE</span>
              <span className="preview-demo">DEMO</span>
            </div>
            <div className="preview-document">
              <FileText size={22} />
              <div>
                <strong>Client onboarding brief</strong>
                <span>2 pages · selected source</span>
              </div>
              <CheckCircle2 size={17} />
            </div>
            <div className="preview-answer">
              <span className="public-eyebrow">01 / UNDERSTAND</span>
              <h2>What is still missing before kickoff?</h2>
              <p>
                The budget, target launch date, and approval contact need
                confirmation.
              </p>
              <span className="preview-evidence">
                Supported by page 2 <ArrowUpRight size={12} />
              </span>
            </div>
            <div className="preview-action">
              <span className="public-eyebrow">02 / MOVE FORWARD</span>
              <strong>Request the missing onboarding details</strong>
              <span>
                <Check size={14} /> You review. You decide what to save.
              </span>
            </div>
            <div className="preview-footer">
              <ShieldCheck size={14} /> Private documents are evidence, not
              official authority.
            </div>
          </div>
        </section>
        <section className="public-process" aria-label="How BizGuide works">
          {[
            [
              "01",
              "Bring the right context",
              "Select a document and a question. Start without a business profile.",
            ],
            [
              "02",
              "Inspect the evidence",
              "Read the supporting passage and page. See what is still unknown.",
            ],
            [
              "03",
              "Choose your next step",
              "Edit a suggested action and confirm it. Keep its evidence attached.",
            ],
          ].map(([number, title, detail]) => (
            <article key={number}>
              <span>{number}</span>
              <h2>{title}</h2>
              <p>{detail}</p>
            </article>
          ))}
        </section>
        <section className="public-limit">
          <ShieldCheck size={22} />
          <div>
            <h2>Clarity includes knowing the limits.</h2>
            <p>
              BizGuide is an educational beta. Document support does not
              establish current law, so verify legal and tax specifics against
              official sources or a qualified professional.
            </p>
          </div>
          <a href="#case-study">
            See the product decisions <ArrowUpRight size={15} />
          </a>
        </section>
      </main>
      <footer className="public-footer">
        <span>BizGuide AI · Documents → evidence → action</span>
        <span>Early product hypothesis. Customer validation is pending.</span>
      </footer>
    </div>
  );
}

export function DemoPage() {
  const [goal, setGoal] = useState("understand");
  const [selected, setSelected] = useState(false);
  const [analyzed, setAnalyzed] = useState(false);
  const [savedTasks, setSavedTasks] = useState([]);
  const [resetKey, setResetKey] = useState(0);
  const [showSaved, setShowSaved] = useState(false);
  const [evidenceSeen, setEvidenceSeen] = useState(false);
  const workflow = useRef(null);

  function analyze(event) {
    event.preventDefault();
    if (!selected || analyzed) return;
    workflow.current = startWorkflow("demo", goal);
    setAnalyzed(true);
    trackWorkflow(workflow.current, "supported_answer_received", {
      citation_count: 2,
      suggestion_count: demoActions.length,
    });
  }
  function reset() {
    trackWorkflow(workflow.current, "demo_reset");
    workflow.current = null;
    setGoal("understand");
    setSelected(false);
    setAnalyzed(false);
    setSavedTasks([]);
    setShowSaved(false);
    setEvidenceSeen(false);
    setResetKey((value) => value + 1);
  }
  async function save(action, changes) {
    const existing = savedTasks.find(
      (task) => task.source_action_id === action.id,
    );
    if (existing) return existing;
    const task = {
      ...changes,
      id: action.id,
      source_action_id: action.id,
      evidence_refs: demoCitations.filter((citation) =>
        action.citation_refs.includes(citation.evidence_id),
      ),
    };
    setSavedTasks((current) =>
      current.some((item) => item.id === task.id)
        ? current
        : [...current, task],
    );
    trackWorkflow(workflow.current, "action_confirmed");
    return task;
  }
  return (
    <div className="public-site">
      <PublicHeader />
      <main id="main-content" className="demo-main">
        <div className="demo-heading">
          <div>
            <p className="public-eyebrow">EXPLORE THE WORKFLOW</p>
            <h1>A clearer start for Northstar Studio.</h1>
            <p>A fictional agency preparing a client website project.</p>
          </div>
          <button type="button" className="workflow-secondary" onClick={reset}>
            <RotateCcw size={15} /> Reset demo
          </button>
        </div>
        <div className="demo-disclosure">
          <span>PREPARED DEMO</span>
          <p>
            Synthetic document and prepared responses. No live AI, uploads, or
            production records. Changes last only until you leave or reset.
          </p>
        </div>
        <ol className="demo-steps" aria-label="Workflow progress">
          {["Select a source", "Review evidence", "Confirm an action"].map(
            (label, index) => (
              <li
                key={label}
                className={
                  (
                    index === 0
                      ? selected
                      : index === 1
                        ? evidenceSeen
                        : savedTasks.length > 0
                  )
                    ? "complete"
                    : ""
                }
              >
                <span>{index + 1}</span>
                {label}
              </li>
            ),
          )}
        </ol>
        <div className="demo-grid">
          <section className="demo-source" aria-labelledby="demo-source-title">
            <div className="demo-panel-title">
              <FileText size={19} />
              <h2 id="demo-source-title">Your source</h2>
              <a
                href="/demo/northstar-client-onboarding.pdf"
                target="_blank"
                rel="noreferrer"
              >
                Open PDF <ArrowUpRight size={14} />
              </a>
            </div>
            <form onSubmit={analyze}>
              <label className="demo-select">
                <input
                  type="checkbox"
                  checked={selected}
                  disabled={analyzed}
                  onChange={(event) => setSelected(event.target.checked)}
                />
                <span>
                  <strong>Client onboarding brief</strong>
                  <small>Synthetic PDF · 2 pages</small>
                </span>
              </label>
              <label className="demo-goal">
                Your goal
                <select
                  value={goal}
                  disabled={analyzed}
                  onChange={(event) => setGoal(event.target.value)}
                >
                  <option value="understand">Understand this document</option>
                  <option value="next_steps">Find my next steps</option>
                </select>
              </label>
              <button
                className="workflow-primary"
                disabled={!selected || analyzed}
              >
                {analyzed ? "Analysis ready" : "Analyze selected document"}{" "}
                <ArrowRight size={15} />
              </button>
            </form>
            <div className="demo-pages">
              {demoDocument.pages.map((page) => (
                <article className="demo-paper" key={page.number}>
                  <span>NORTHSTAR STUDIO · CLIENT BRIEF</span>
                  <h3>{page.heading}</h3>
                  <p>{page.text}</p>
                  <small>Page {page.number} of 2 · Synthetic document</small>
                </article>
              ))}
            </div>
          </section>
          <section
            className="demo-results"
            aria-live="polite"
            aria-label="Document analysis"
          >
            {!analyzed ? (
              <div className="demo-waiting">
                <div>
                  <ShieldCheck size={32} />
                </div>
                <p className="public-eyebrow">
                  A LITTLE CONTEXT GOES A LONG WAY
                </p>
                <h2>
                  Start with the document.
                  <br />
                  Leave with a next step.
                </h2>
                <p>
                  Select the sample brief and choose your goal. Then inspect the
                  passages behind each finding.
                </p>
              </div>
            ) : (
              <div key={resetKey}>
                <div className="demo-panel-title">
                  <span className="demo-result-dot" />
                  <h2>
                    {goal === "understand"
                      ? "What the brief tells us"
                      : "Before you start the project"}
                  </h2>
                  <span className="demo-source-status">Document support</span>
                </div>
                <div className="demo-findings">
                  {demoFindings.map((finding) => (
                    <p key={finding.text}>
                      {finding.text} <sup>[{finding.reference}]</sup>
                    </p>
                  ))}
                </div>
                <p className="demo-missing">
                  <strong>Still unknown:</strong> budget, target launch date,
                  and approval contact.
                </p>
                <div className="demo-evidence">
                  <h3>Inspect the supporting evidence</h3>
                  {demoCitations.map((citation) => (
                    <details
                      key={citation.evidence_id}
                      onToggle={(event) => {
                        if (event.currentTarget.open) {
                          setEvidenceSeen(true);
                          trackWorkflow(workflow.current, "evidence_opened");
                        }
                      }}
                    >
                      <summary>
                        Evidence {citation.page_number} · page{" "}
                        {citation.page_number}
                      </summary>
                      <blockquote>{citation.snippet}</blockquote>
                    </details>
                  ))}
                </div>
                <ActionSuggestions
                  key={resetKey}
                  actions={demoActions}
                  businesses={[demoBusiness]}
                  defaultBusinessId={demoBusiness.id}
                  onSave={save}
                  onOpenTask={() => setShowSaved(true)}
                />
                <p className="demo-note">
                  Private document evidence, not a verified legal or tax
                  conclusion.
                </p>
              </div>
            )}
          </section>
        </div>
        {showSaved && (
          <section className="demo-saved" aria-label="Saved demo actions">
            <h2>Your confirmed actions</h2>
            <p>Temporary demo records for Northstar Studio.</p>
            {savedTasks.map((task) => (
              <article key={task.id}>
                <CheckCircle2 size={20} />
                <div>
                  <h3>{task.title}</h3>
                  <p>
                    {task.due_date
                      ? `Your chosen due date: ${task.due_date}`
                      : "No due date selected"}{" "}
                    · Evidence retained
                  </p>
                  {task.evidence_refs.map((citation) => (
                    <details key={citation.evidence_id}>
                      <summary>
                        Original evidence · page {citation.page_number}
                      </summary>
                      <p>{citation.snippet}</p>
                    </details>
                  ))}
                </div>
              </article>
            ))}
          </section>
        )}
      </main>
      <footer className="public-footer">
        <span>Your decisions stay yours.</span>
        <a href="#workspace">
          Open your own workspace <ArrowUpRight size={14} />
        </a>
      </footer>
    </div>
  );
}

function getRouteState() {
  const hash = window.location.hash || "";
  const search = new URLSearchParams(window.location.search || "");
  const hashParams = new URLSearchParams(hash.startsWith("#") ? hash.slice(1) : hash);
  const path = (window.location.pathname || "/").replace(/\/+$/, "") || "/";

  const hasAuthCallback =
    search.has("code") ||
    search.has("error") ||
    search.has("error_code") ||
    search.has("token_hash") ||
    hashParams.has("access_token") ||
    hashParams.has("refresh_token") ||
    hashParams.has("error") ||
    hashParams.has("error_code") ||
    ["recovery", "signup", "magiclink", "invite", "email_change"].includes(hashParams.get("type") || "");

  if (hasAuthCallback) {
    const isRecovery = hashParams.get("type") === "recovery" || search.get("type") === "recovery";
    return { view: "workspace", authMode: isRecovery ? "recovery" : "signin" };
  }

  if (hash === "#workspace") return { view: "workspace", authMode: path === "/signup" ? "signup" : path === "/reset-password" ? "forgot" : "signin" };
  if (hash === "#demo") return { view: "demo", authMode: "signin" };
  if (hash === "#case-study") return { view: "case-study", authMode: "signin" };
  if (hash === "#home") return { view: "home", authMode: "signin" };

  if (path === "/login" || path === "/signin") return { view: "workspace", authMode: "signin" };
  if (path === "/signup" || path === "/register") return { view: "workspace", authMode: "signup" };
  if (path === "/reset-password" || path === "/forgot-password") return { view: "workspace", authMode: "forgot" };
  if (path === "/workspace" || path === "/dashboard") return { view: "workspace", authMode: "signin" };
  if (path === "/demo") return { view: "demo", authMode: "signin" };
  if (path === "/case-study") return { view: "case-study", authMode: "signin" };

  return { view: "home", authMode: "signin" };
}

export default function PublicExperience() {
  const [routeState, setRouteState] = useState(getRouteState);
  useEffect(() => {
    const changed = () => {
      setRouteState(getRouteState());
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", changed);
    window.addEventListener("popstate", changed);
    return () => {
      window.removeEventListener("hashchange", changed);
      window.removeEventListener("popstate", changed);
    };
  }, []);
  if (routeState.view === "workspace")
    return (
      <Suspense
        fallback={
          <div className="public-loading" role="status">
            Opening workspace…
          </div>
        }
      >
        <Workspace initialAuthMode={routeState.authMode} />
      </Suspense>
    );
  if (routeState.view === "case-study")
    return (
      <Suspense fallback={<div role="status">Opening product story…</div>}>
        <CaseStudy />
      </Suspense>
    );
  return (
    <>
      <a
        className="skip-link"
        href="#main-content"
        onClick={(event) => {
          event.preventDefault();
          const main = document.getElementById("main-content");
          main?.setAttribute("tabindex", "-1");
          main?.focus();
        }}
      >
        Skip to main content
      </a>
      {routeState.view === "demo" ? <DemoPage /> : <LandingPage />}
    </>
  );
}
