import "./PublicExperience.css";

export default function ProductCaseStudy() {
  return (
    <div className="public-site">
      <header className="public-header">
        <a href="#home" aria-label="BizGuide home">
          <img src="/brand/bizguide-ai-logo-light-compact.svg" alt="BizGuide AI" />
        </a>
        <a className="workflow-primary" href="#demo">
          Explore demo ↗
        </a>
      </header>
      <main className="case-study-main">
        <p className="public-eyebrow">PRODUCT CASE STUDY / EDUCATIONAL BETA</p>
        <h1>
          From answering questions
          <br />
          to helping someone move forward.
        </h1>
        <p className="case-study-lead">
          BizGuide explores a simple hypothesis: first-time service-business
          founders need help turning unfamiliar documents into evidence-linked
          next steps.
        </p>
        <section>
          <h2>The starting point</h2>
          <p>
            The product already supported business profiles, PDF ingestion,
            conversations, compliance planning, and source review. The breadth
            obscured the main journey, and a sign-in wall made the product
            difficult to evaluate quickly.
          </p>
        </section>
        <section>
          <h2>The decision</h2>
          <p>
            Focus on one workflow: select a document, understand its findings,
            inspect a passage, and confirm an editable action. Keep business
            setup optional until an action needs a workspace. Preserve reviewed
            compliance as a separate capability.
          </p>
          <p>
            More industries, more agents, and broader regulatory coverage were
            deferred. The priority was a complete, reliable journey using the
            existing foundations.
          </p>
        </section>
        <section>
          <h2>Before → after</h2>
          <div className="case-study-comparison">
            <article>
              <h3>Before</h3>
              <p>
                Sign in → navigate profiles/uploads/chat → interpret a long
                answer → manually recreate a task.
              </p>
            </article>
            <article>
              <h3>After</h3>
              <p>
                Explore a synthetic demo → select a source → inspect findings
                and evidence → edit and confirm a linked action.
              </p>
            </article>
          </div>
        </section>
        <section>
          <h2>How success is measured</h2>
          <p>
            Workflow completion, time to a supported answer, evidence
            inspection, action confirmation, and failure rates. Demo, internal
            tests, and any future real-user traffic are reported separately.
          </p>
          <p>
            A curated 30-scenario evaluation checks useful findings, matching
            passages, missing information, and access boundaries. Automated
            checks establish provenance and isolation; semantic usefulness still
            requires review.
          </p>
        </section>
        <section>
          <h2>Observed internal results</h2>
          <div className="case-study-comparison">
            <article>
              <h3>Evidence continuity</h3>
              <p>
                3/3 revised test runs retained the action-to-answer evidence
                link; 0/3 original runs did. Both journeys required eight
                scripted interactions.
              </p>
            </article>
            <article>
              <h3>No speed-up claim</h3>
              <p>
                Median automated completion was 2.14 seconds before and 2.93
                seconds after. This small, prepared-data benchmark excludes
                human reading and live AI latency.
              </p>
            </article>
          </div>
          <p>
            The initial Gemini run returned 20 answers: 18 passed automatic
            screening and two needed review. Daily free-tier quota prevented two
            model boundary cases from completing. The source-label clarification
            still needs live re-evaluation, and owner semantic review remains
            pending. The 27/30 quality gate is open.
          </p>
        </section>
        <section>
          <h2>What this does not establish</h2>
          <p>
            There are no validated customer adoption, growth, retention, or
            willingness-to-pay results. Recruitment is deferred. Prepared demo
            responses are not model evaluation results, and the older 1,000-case
            trust manifest is not a set of passed evaluations.
          </p>
        </section>
        <section>
          <h2>AI-assisted development</h2>
          <p>
            AI assisted implementation and test authoring. The product
            direction, scope decisions, verification results, and remaining gaps
            are documented for owner review. Implementation assistance is not
            evidence of customer discovery.
          </p>
        </section>
        <a className="workflow-primary" href="#demo">
          Walk through the product ↗
        </a>
      </main>
    </div>
  );
}
