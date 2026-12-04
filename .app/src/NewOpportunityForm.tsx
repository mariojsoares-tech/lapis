import { useCallback, useMemo, useState } from "react";
import { useProfile } from "./profile";

const headers = { "content-type": "application/json" };

function isValidHttpUrl(v: string): boolean {
  try {
    const u = new URL(v);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

// Create-opportunity form, shared by the ProductView rail (inline) and the
// opportunities overview (modal). POSTs /api/opportunities and hands the new
// slug to onCreated.
export function NewOpportunityForm({
  products,
  onCreated,
  onError,
}: {
  products: string[];
  onCreated: (slug: string) => void;
  onError: (message: string) => void;
}) {
  const roadmapLabel = useProfile()?.roadmap?.kind ?? "Roadmap";
  const [name, setName] = useState("");
  const [problem, setProblem] = useState("");
  const [product, setProduct] = useState("");
  const [roadmapUrl, setRoadmapUrl] = useState("");
  const [creating, setCreating] = useState(false);

  const canSubmit = useMemo(() => {
    return (
      name.trim().length > 0 &&
      product.length > 0 &&
      isValidHttpUrl(roadmapUrl.trim())
    );
  }, [name, product, roadmapUrl]);

  const submit = useCallback(async () => {
    if (!canSubmit) return;
    setCreating(true);
    try {
      const res = await fetch("/api/opportunities", {
        method: "POST",
        headers,
        body: JSON.stringify({
          name,
          product,
          roadmap_url: roadmapUrl,
          problem_statement: problem,
        }),
      });
      if (!res.ok) {
        const body = await res.text();
        throw new Error(`create failed: ${res.status} ${body}`);
      }
      const { slug } = (await res.json()) as { slug: string };
      onCreated(slug);
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setCreating(false);
    }
  }, [canSubmit, name, problem, product, roadmapUrl, onCreated, onError]);

  return (
    <div className="rail-form">
      <label className="rail-label">
        Name
        <input
          type="text"
          placeholder="e.g. Mobile SSO"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoFocus
        />
      </label>

      <label className="rail-label">
        Product
        {products.length > 0 ? (
          <select value={product} onChange={(e) => setProduct(e.target.value)}>
            <option value="" disabled>
              Select a product
            </option>
            {products.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        ) : (
          <input
            type="text"
            placeholder="e.g. Web app"
            value={product}
            onChange={(e) => setProduct(e.target.value)}
          />
        )}
      </label>

      <label className="rail-label">
        {roadmapLabel} link
        <input
          type="url"
          placeholder="https://..."
          value={roadmapUrl}
          onChange={(e) => setRoadmapUrl(e.target.value)}
        />
        {roadmapUrl.length > 0 && !isValidHttpUrl(roadmapUrl.trim()) ? (
          <span className="rail-hint">must be a valid http or https URL</span>
        ) : null}
      </label>

      <label className="rail-label">
        Problem statement (optional)
        <textarea
          placeholder="One line is fine."
          value={problem}
          onChange={(e) => setProblem(e.target.value)}
          rows={2}
        />
      </label>

      <button
        type="button"
        className="rail-create"
        onClick={submit}
        disabled={creating || !canSubmit}
      >
        {creating ? "Creating..." : "Create"}
      </button>
    </div>
  );
}
