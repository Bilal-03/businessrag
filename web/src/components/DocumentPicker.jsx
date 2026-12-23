import { useEffect, useState } from "react";
import "./DocumentWorkflow.css";

export default function DocumentPicker({
  apiUrl,
  accessToken,
  businessId,
  selectedIds,
  onChange,
  refreshKey = 0,
  disabled,
}) {
  const [documents, setDocuments] = useState([]);
  const [status, setStatus] = useState("loading");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setStatus("loading");
    fetch(
      `${apiUrl}/api/documents${businessId ? `?business_id=${encodeURIComponent(businessId)}` : ""}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: controller.signal,
      },
    )
      .then(async (response) => {
        if (!response.ok) throw new Error("Source list unavailable");
        const rows = await response.json();
        if (!Array.isArray(rows)) throw new Error("Invalid source list");
        setDocuments(
          rows.filter(
            (document) =>
              document.status === "indexed" &&
              (document.business_id || null) === (businessId || null),
          ),
        );
        setStatus("ready");
      })
      .catch((error) => {
        if (error.name !== "AbortError") setStatus("error");
      });
    return () => controller.abort();
  }, [apiUrl, accessToken, businessId, refreshKey, revision]);

  return (
    <fieldset className="document-picker" disabled={disabled}>
      <legend>Select sources for this question</legend>
      <p>
        {businessId
          ? "Only indexed documents in this business are listed."
          : "Business setup is optional. Select a personal-workspace document to begin."}
      </p>
      {status === "loading" ? (
        <span role="status">Loading sources…</span>
      ) : status === "error" ? (
        <p role="alert">Sources could not be loaded.</p>
      ) : documents.length === 0 ? (
        <p>
          No indexed PDFs here yet. Add a PDF, then refresh when processing
          finishes.
        </p>
      ) : (
        documents.map((document) => (
          <label key={document.id} className="document-choice">
            <input
              type="checkbox"
              checked={selectedIds.includes(document.id)}
              onChange={(event) =>
                onChange(
                  event.target.checked
                    ? [...selectedIds, document.id].slice(0, 10)
                    : selectedIds.filter((id) => id !== document.id),
                )
              }
            />
            <span>{document.file_name}</span>
            <small>Indexed</small>
          </label>
        ))
      )}
      <button
        type="button"
        className="workflow-secondary"
        onClick={() => setRevision((value) => value + 1)}
      >
        Refresh sources
      </button>
    </fieldset>
  );
}
