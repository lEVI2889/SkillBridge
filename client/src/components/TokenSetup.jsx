import { useState } from "react";
import { getToken, setToken } from "../api";

export default function TokenSetup() {
  const [token, setTokenValue] = useState(getToken());
  const [saved, setSaved] = useState(false);
  return (
    <details open className="rounded-xl border border-slate-200 bg-white px-4 py-3">
      <summary className="cursor-pointer text-sm font-semibold text-slate-700">Connect your account</summary>
      <p className="mt-2 text-sm text-slate-600">Paste a valid JWT. Use an instructor token to create courses and an admin token to review them. For local demo accounts and sample skills, run <code className="rounded bg-slate-100 px-1">npm --prefix server run seed:dev</code> and paste the printed role token here.</p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <input aria-label="JWT access token" className="field" value={token} onChange={(event) => setTokenValue(event.target.value)} placeholder="Paste your JWT access token" />
        <button className="btn-secondary shrink-0" onClick={() => { setToken(token); setSaved(true); }}>Save token</button>
        <button className="btn-secondary shrink-0" onClick={() => { setToken(""); setTokenValue(""); setSaved(false); }}>Clear</button>
      </div>
      {saved && <p className="mt-2 text-sm text-emerald-700">Token saved for this browser.</p>}
    </details>
  );
}
