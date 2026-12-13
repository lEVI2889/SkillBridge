import { useRef, useState } from "react";
import axios from "axios";

const API_URL = import.meta.env.VITE_API_BASE_URL || import.meta.env.VITE_API_URL || "http://localhost:5001/api";

export default function ThumbnailUpload({ value, onChange, uploadUrl = "/uploads/thumbnail", removeUrl }) {
  const inputRef = useRef(null);
  const [tab, setTab] = useState("file");
  const [preview, setPreview] = useState("");
  const [progress, setProgress] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");

  const current = typeof value === "string" ? value : value?.url || "";

  async function upload(file) {
    if (!file) return;
    setError("");
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setError("Only PNG, JPG, and WebP images are allowed.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("The image must be smaller than 5 MB.");
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    setPreview(objectUrl);
    setProgress(0);
    setUploading(true);

    const form = new FormData();
    form.append("file", file);
    try {
      const devUser = JSON.parse(localStorage.getItem("skillbridge_dev_role") || "null");
      const headers = {};
      if (devUser?._id) headers["x-dev-user-id"] = devUser._id;
      const token = localStorage.getItem("skillbridge_token") || "";
      if (token) headers.Authorization = `Bearer ${token}`;

      const response = await axios.post(`${API_URL}${uploadUrl}`, form, {
        headers,
        onUploadProgress(event) {
          if (event.total) setProgress(Math.round((event.loaded / event.total) * 100));
        },
      });
      onChange(response.data.thumbnail || { url: response.data.url, publicId: response.data.publicId });
      setPreview("");
    } catch (reason) {
      const message = reason.response?.data?.message;
      setError(message || reason.message || "Thumbnail upload failed.");
      setPreview("");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function remove() {
    setError("");
    try {
      if (removeUrl) {
        const devUser = JSON.parse(localStorage.getItem("skillbridge_dev_role") || "null");
        const headers = {};
        if (devUser?._id) headers["x-dev-user-id"] = devUser._id;
        await axios.delete(`${API_URL}${removeUrl}`, { headers });
      }
      onChange({ url: "", publicId: null });
      setPreview("");
    } catch (reason) {
      setError(reason.response?.data?.message || reason.message || "Could not remove the thumbnail.");
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <button type="button" className={`btn-secondary ${tab === "file" ? "ring-2 ring-indigo-500" : ""}`} onClick={() => setTab("file")}>Upload image</button>
        <button type="button" className={`btn-secondary ${tab === "url" ? "ring-2 ring-indigo-500" : ""}`} onClick={() => setTab("url")}>Paste image URL</button>
      </div>

      {tab === "file" ? (
        <div
          className={`rounded-xl border-2 border-dashed p-5 text-center ${dragging ? "border-indigo-500 bg-indigo-50" : "border-slate-300 bg-slate-50"}`}
          onDragEnter={(event) => { event.preventDefault(); setDragging(true); }}
          onDragOver={(event) => event.preventDefault()}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => { event.preventDefault(); setDragging(false); upload(event.dataTransfer.files?.[0]); }}
        >
          <input
            ref={inputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(event) => upload(event.target.files?.[0])}
          />
          {(preview || current) ? (
            <div className="space-y-3">
              <img src={preview || current} alt="Thumbnail preview" className="mx-auto h-32 w-52 rounded-xl object-cover" />
              {uploading && <div className="h-2 overflow-hidden rounded-full bg-slate-200"><div className="h-full bg-indigo-600 transition-all" style={{ width: `${progress}%` }} /></div>}
              <div className="flex justify-center gap-2">
                <button type="button" className="btn-secondary" disabled={uploading} onClick={() => inputRef.current?.click()}>Replace</button>
                <button type="button" className="btn-danger" disabled={uploading} onClick={remove}>Remove</button>
              </div>
            </div>
          ) : (
            <div>
              <p className="text-sm text-slate-600">Drag and drop a PNG, JPG, or WebP here</p>
              <button type="button" className="btn-primary mt-3" disabled={uploading} onClick={() => inputRef.current?.click()}>Choose from computer</button>
            </div>
          )}
        </div>
      ) : (
        <input
          className="field"
          placeholder="https://example.com/image.jpg"
          value={current}
          onChange={(event) => onChange({ url: event.target.value, publicId: null })}
        />
      )}

      {uploading && <p className="text-sm font-semibold text-indigo-700">Uploading… {progress}%</p>}
      {error && <p className="text-sm font-semibold text-rose-700">{error}</p>}
    </div>
  );
}
