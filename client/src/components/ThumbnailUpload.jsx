import { useState } from "react";
import { api } from "../api";

export default function ThumbnailUpload({ value, onChange }) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");

  async function upload(file) {
    if (!file) return;
    setError("");
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
      setError("Choose a JPG, PNG, or WebP image smaller than 5 MB.");
      return;
    }
    setUploading(true);
    try {
      const signature = await api("/uploads/cloudinary-signature");
      const form = new FormData();
      form.append("file", file);
      form.append("api_key", signature.apiKey);
      form.append("timestamp", signature.timestamp);
      form.append("folder", signature.folder);
      form.append("allowed_formats", signature.allowed_formats);
      form.append("signature", signature.signature);
      const response = await fetch(`https://api.cloudinary.com/v1_1/${signature.cloudName}/image/upload`, {
        method: "POST",
        body: form,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message || "Thumbnail upload failed.");
      onChange(result.secure_url);
    } catch (reason) {
      setError(reason.message);
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="space-y-2">
      <label className="label" htmlFor="thumbnail-url">Thumbnail image</label>
      <input id="thumbnail-url" className="field" placeholder="https://... or upload an image" value={value || ""} onChange={(event) => onChange(event.target.value)} />
      <input type="file" accept="image/*" className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-indigo-50 file:px-3 file:py-2 file:font-semibold file:text-indigo-700" onChange={(event) => upload(event.target.files?.[0])} disabled={uploading} />
      {uploading && <p className="text-sm text-slate-500">Uploading thumbnail…</p>}
      {error && <p className="text-sm text-rose-700">{error}</p>}
      {value && <img src={value} alt="Course thumbnail preview" className="h-28 w-48 rounded-xl object-cover" />}
    </div>
  );
}
