import { useState } from "react";
import { ArrowUpRight, CheckCircle2 } from "lucide-react";
import "./DocumentWorkflow.css";

function ActionCard({
  action,
  businesses,
  defaultBusinessId,
  onSave,
  onCreateBusiness,
  onOpenTask,
}) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(action.title);
  const [dueDate, setDueDate] = useState("");
  const [businessId, setBusinessId] = useState(
    defaultBusinessId || businesses[0]?.id || "",
  );
  const [businessName, setBusinessName] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(null);
  const [error, setError] = useState("");

  async function confirm(event) {
    event.preventDefault();
    if (saving || saved) return;
    setSaving(true);
    setError("");
    try {
      let selectedId = businessId;
      if (!selectedId) {
        const business = await onCreateBusiness(businessName.trim());
        selectedId = business.id;
        setBusinessId(selectedId);
      }
      const task = await onSave(action, {
        title: title.trim(),
        due_date: dueDate || null,
        business_id: selectedId,
      });
      setSaved(task);
      setEditing(false);
    } catch (failure) {
      setError(
        failure.message ||
          "Your action could not be saved. Your edits are still here.",
      );
    } finally {
      setSaving(false);
    }
  }

  const evidenceLabel = action.citation_refs
    .map((ref) => ref.replace("document:", ""))
    .join(", ");

  return (
    <article className={`action-card ${editing ? "is-editing" : ""}`}>
      <div className="action-card-compact-row">
        <div className="action-card-copy">
          <h4>{saved?.title || action.title}</h4>
          <span className="action-card-meta">
            Evidence {evidenceLabel}
            {saved && (
              <span className="action-saved">
                <CheckCircle2 size={14} aria-hidden="true" /> Saved
              </span>
            )}
          </span>
        </div>
        {saved ? (
          <button
            type="button"
            className="workflow-secondary action-row-btn"
            onClick={() => onOpenTask?.(saved)}
          >
            View saved action <ArrowUpRight size={15} aria-hidden="true" />
          </button>
        ) : !editing ? (
          <button
            type="button"
            className="workflow-secondary action-row-btn"
            onClick={() => setEditing(true)}
          >
            Review & save <ArrowUpRight size={15} aria-hidden="true" />
          </button>
        ) : null}
      </div>
      {error && (
        <p className="workflow-inline-error" role="alert">
          {error}
        </p>
      )}
      {editing && (
        <div className="action-expanded">
          <p>{action.rationale}</p>
          <small>Based on evidence {evidenceLabel}. Review before acting.</small>
          <form onSubmit={confirm} className="action-editor">
            <label>
              Action title
              <input
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                required
                maxLength={240}
                disabled={saving}
              />
            </label>
            <label>
              Due date (optional)
              <input
                type="date"
                value={dueDate}
                onChange={(event) => setDueDate(event.target.value)}
                disabled={saving}
              />
            </label>
            {businesses.length > 0 && (
              <label>
                Save to business
                <select
                  value={businessId}
                  onChange={(event) => setBusinessId(event.target.value)}
                  disabled={saving}
                  required
                >
                  {businesses.map((business) => (
                    <option key={business.id} value={business.id}>
                      {business.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {!businessId && (
              <label>
                Business name
                <input
                  value={businessName}
                  onChange={(event) => setBusinessName(event.target.value)}
                  placeholder="Your service business"
                  required
                  maxLength={200}
                  disabled={saving}
                />
                <small>
                  A name is enough to save your first action. Add other business
                  details later.
                </small>
              </label>
            )}
            <p className="action-note">
              You choose the date. This is a planning task, not a verified legal
              obligation.
            </p>
            <div className="workflow-button-row">
              <button
                className="workflow-primary"
                disabled={
                  saving || !title.trim() || (!businessId && !businessName.trim())
                }
              >
                {saving ? "Saving…" : "Confirm & save action"}
              </button>
              <button
                type="button"
                className="workflow-secondary"
                onClick={() => setEditing(false)}
                disabled={saving}
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}
    </article>
  );
}

export default function ActionSuggestions({
  actions = [],
  businesses = [],
  defaultBusinessId,
  onSave,
  onCreateBusiness,
  onOpenTask,
}) {
  if (!actions.length) return null;
  return (
    <section className="action-suggestions" aria-label="Suggested actions">
      <div className="action-suggestions-header">
        <h3>Suggested next steps ({actions.length})</h3>
        <span>Optional · nothing saved until you confirm</span>
      </div>
      {actions.map((action) => (
        <ActionCard
          key={action.id}
          action={action}
          businesses={businesses}
          defaultBusinessId={defaultBusinessId}
          onSave={onSave}
          onCreateBusiness={onCreateBusiness}
          onOpenTask={onOpenTask}
        />
      ))}
    </section>
  );
}
