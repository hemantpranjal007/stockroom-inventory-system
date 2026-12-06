import { useState, useRef } from "react";
import { api } from "../api.js";
import { useToast } from "../toast.jsx";
import PageHero from "../components/PageHero.jsx";

/** Naively parse a CSV buffer for client-side preview (header + up to 5 data rows). */
function previewCsv(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return { headers: [], rows: [] };
  const splitLine = (l) => l.split(",").map((c) => c.trim().replace(/^"|"$/g, ""));
  const headers = splitLine(lines[0]);
  const rows = lines.slice(1, 6).map(splitLine); // show up to 5 data rows
  return { headers, rows };
}

export default function Import({ refresh }) {
  const toast = useToast();
  const inputRef = useRef(null);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState(null);
  const [err, setErr] = useState("");

  const onFile = (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setFile(f);
    setResult(null);
    setErr("");

    if (f.name.endsWith(".csv")) {
      const reader = new FileReader();
      reader.onload = (ev) => setPreview(previewCsv(ev.target.result));
      reader.readAsText(f);
    } else {
      // For XLSX we can't easily preview client-side without a library; just show file info.
      setPreview(null);
    }
  };

  const onDrop = (e) => {
    e.preventDefault();
    const f = e.dataTransfer.files?.[0];
    if (!f) return;
    // Simulate a file input change
    const dt = new DataTransfer();
    dt.items.add(f);
    inputRef.current.files = dt.files;
    onFile({ target: { files: dt.files } });
  };

  const submit = async () => {
    if (!file) return;
    setUploading(true);
    setErr("");
    setResult(null);
    try {
      const r = await api.importProducts(file);
      setResult(r);
      if (r.created > 0 || r.updated > 0) {
        toast(`Import complete: ${r.created} created, ${r.updated} updated`);
        refresh();
      } else if (!r.errors.length) {
        toast("No changes — file matched existing products exactly");
      }
    } catch (x) {
      setErr(x.message);
    } finally {
      setUploading(false);
    }
  };

  const reset = () => {
    setFile(null);
    setPreview(null);
    setResult(null);
    setErr("");
    if (inputRef.current) inputRef.current.value = "";
  };

  return (
    <>
      <PageHero
        variant="products"
        eyebrow="Admin · Products"
        title="Import products"
        summary="Upload a CSV or Excel file to bulk-create or update products. Existing SKUs are updated; new SKUs are created."
        actions={
          <a
            href="/product_template.csv"
            download="product_template.csv"
            className="linklike"
            style={{ fontSize: 13 }}
          >
            ↓ Download CSV template
          </a>
        }
      />

      <div className="card" style={{ marginBottom: 16 }}>
        <h3>Expected columns</h3>
        <p className="muted sm" style={{ margin: "0 0 10px" }}>
          Headers are case-insensitive. <code>cost</code> and <code>price</code> are in rupees (e.g. <code>199.50</code>). All other columns are required except <code>category</code>, <code>stock</code> and <code>reorder_level</code> which default to <code>General</code>, <code>0</code> and <code>5</code>.
        </p>
        <div style={{ overflowX: "auto" }}>
          <table>
            <thead>
              <tr>
                {["sku", "name", "category", "cost", "price", "stock", "reorder_level"].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="mono">SKU-001</td>
                <td>Example Widget</td>
                <td className="muted">Tools</td>
                <td className="r">99.00</td>
                <td className="r">149.50</td>
                <td className="r">50</td>
                <td className="r">10</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <h3>Upload file</h3>

        {/* Drop zone */}
        <div
          className={"import-drop" + (file ? " has-file" : "")}
          onDragOver={(e) => e.preventDefault()}
          onDrop={onDrop}
          onClick={() => inputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => e.key === "Enter" && inputRef.current?.click()}
          aria-label="Click or drag a CSV or XLSX file here"
        >
          <input
            ref={inputRef}
            type="file"
            accept=".csv,.xlsx,.xls"
            onChange={onFile}
            style={{ display: "none" }}
          />
          {file ? (
            <div className="drop-file-info">
              <span className="drop-icon">📄</span>
              <span>
                <b>{file.name}</b>
                <span className="muted sm"> · {(file.size / 1024).toFixed(1)} KB</span>
              </span>
              <button
                className="linklike"
                style={{ marginLeft: "auto", fontSize: 12 }}
                onClick={(e) => { e.stopPropagation(); reset(); }}
              >
                Remove
              </button>
            </div>
          ) : (
            <div className="drop-placeholder">
              <span className="drop-icon" aria-hidden="true">⬆</span>
              <span>Click or drag a <b>.csv</b> or <b>.xlsx</b> file here</span>
              <span className="muted sm">Max 5 MB</span>
            </div>
          )}
        </div>

        {/* CSV preview table */}
        {preview && (
          <div style={{ marginTop: 16 }}>
            <p className="muted sm" style={{ margin: "0 0 8px" }}>
              Preview (first {preview.rows.length} row{preview.rows.length !== 1 ? "s" : ""} of data):
            </p>
            <div style={{ overflowX: "auto" }}>
              <table>
                <thead>
                  <tr>{preview.headers.map((h, i) => <th key={i}>{h}</th>)}</tr>
                </thead>
                <tbody>
                  {preview.rows.map((row, r) => (
                    <tr key={r}>{row.map((cell, c) => <td key={c}>{cell}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {!preview && file && !file.name.endsWith(".csv") && (
          <p className="muted sm" style={{ marginTop: 10 }}>
            Excel file selected. Preview not available — click Import to process.
          </p>
        )}

        {err && <p className="error" role="alert" style={{ marginTop: 10 }}>{err}</p>}

        {/* Action buttons */}
        <div className="row gap end" style={{ marginTop: 16 }}>
          {file && <button onClick={reset} disabled={uploading}>Clear</button>}
          <button
            className="primary"
            onClick={submit}
            disabled={!file || uploading}
          >
            {uploading ? "Importing…" : "Import"}
          </button>
        </div>
      </div>

      {/* Results */}
      {result && (
        <div className="card">
          <h3>Import results</h3>
          <div className="import-summary">
            <div className="import-stat">
              <span className="import-stat-num" style={{ color: "var(--ok)" }}>{result.created}</span>
              <span className="muted sm">created</span>
            </div>
            <div className="import-stat">
              <span className="import-stat-num">{result.updated}</span>
              <span className="muted sm">updated</span>
            </div>
            <div className="import-stat">
              <span className="import-stat-num" style={{ color: result.errors.length ? "var(--err)" : "var(--mut)" }}>
                {result.errors.length}
              </span>
              <span className="muted sm">error{result.errors.length !== 1 ? "s" : ""}</span>
            </div>
          </div>

          {result.errors.length > 0 && (
            <div style={{ marginTop: 14 }}>
              <p className="muted sm" style={{ margin: "0 0 8px" }}>Row errors (valid rows were still imported):</p>
              <div className="card flush table-card" style={{ maxHeight: 240 }}>
                <table>
                  <thead><tr><th>Row</th><th>Error</th></tr></thead>
                  <tbody>
                    {result.errors.map((e, i) => (
                      <tr key={i}>
                        <td className="mono r" style={{ width: 60 }}>{e.row}</td>
                        <td className="error">{e.message}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {result.created === 0 && result.updated === 0 && result.errors.length === 0 && (
            <p className="muted sm" style={{ marginTop: 8 }}>No changes — every row matched existing products exactly.</p>
          )}
        </div>
      )}
    </>
  );
}
