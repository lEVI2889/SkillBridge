import { useCallback, useEffect, useState } from "react";
import { DndContext, PointerSensor, KeyboardSensor, useSensor, useSensors, closestCenter } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy, arrayMove } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { api, jsonBody } from "../../api";
import Notice from "../../components/Notice";
import ThumbnailUpload from "../../components/ThumbnailUpload";

const initialForm = { title: "", description: "", courses: [], thumbnail: { url: "", publicId: null }, thumbnailUrl: "", targetRole: "", bundlePrice: "", price: "", isFree: false };

function SortableTrackCourse({ id, title }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  return <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.45 : 1 }} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"><button type="button" className="cursor-grab px-1 text-slate-500" aria-label={`Drag ${title}`} {...attributes} {...listeners}>::</button><span className="font-semibold">{title}</span></div>;
}

function TrackCourseOrder({ courses, selectedIds, onChange }) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
  const selected = selectedIds.map((id) => courses.find((course) => String(course._id) === String(id))).filter(Boolean);
  if (!selected.length) return null;
  return (
    <div className="space-y-2">
      <span className="label">Course bundle order</span>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={({ active, over }) => {
        if (!over || active.id === over.id) return;
        const oldIndex = selectedIds.findIndex((id) => String(id) === String(active.id));
        const newIndex = selectedIds.findIndex((id) => String(id) === String(over.id));
        if (oldIndex >= 0 && newIndex >= 0) onChange(arrayMove(selectedIds, oldIndex, newIndex));
      }}>
        <SortableContext items={selectedIds} strategy={verticalListSortingStrategy}>
          <div className="space-y-2">{selected.map((course) => <SortableTrackCourse key={String(course._id)} id={String(course._id)} title={course.title} />)}</div>
        </SortableContext>
      </DndContext>
    </div>
  );
}

export default function TracksPage() {
  const [tracks, setTracks] = useState([]);
  const [courses, setCourses] = useState([]);
  const [form, setForm] = useState(initialForm);
  const [editing, setEditing] = useState("");
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [trackData, courseData] = await Promise.all([api("/tracks/mine"), api("/courses/mine")]);
      setTracks(trackData.tracks);
      setCourses(courseData.courses.filter((course) => course.status === "published"));
      setError("");
    } catch (reason) { setError(reason.message); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  function edit(track) {
    setEditing(track._id);
    setForm({ title: track.title, description: track.description, courses: track.courses.map((course) => String(course._id || course)), thumbnail: track.thumbnail?.url ? track.thumbnail : { url: track.thumbnailUrl || "", publicId: null }, thumbnailUrl: track.thumbnail?.url || track.thumbnailUrl || "", targetRole: track.targetRole || "", bundlePrice: track.bundlePrice ?? track.price, price: track.bundlePrice ?? track.price, isFree: track.isFree });
    setOpen(true);
  }

  const selectedCourses = courses.filter((course) => form.courses.includes(String(course._id)));
  const originalTotal = selectedCourses.reduce((sum, course) => sum + Number(course.price || 0), 0);
  const bundlePrice = form.isFree ? 0 : Number(form.bundlePrice ?? form.price);
  const discount = originalTotal > 0 ? Math.max(0, Math.round((1 - bundlePrice / originalTotal) * 100)) : 0;
  const bundleTooHigh = !form.isFree && bundlePrice > originalTotal;

  async function save(event) {
    event.preventDefault();
    setError("");
    if (bundleTooHigh) { setError(`Bundle price cannot exceed the course sum of BDT ${originalTotal.toFixed(2)}.`); return; }
    try {
      const payload = { ...form, price: form.isFree ? 0 : Number(form.price) };
      await api(editing ? `/tracks/${editing}` : "/tracks", { method: editing ? "PUT" : "POST", body: jsonBody(payload) });
      setForm(initialForm); setEditing(""); setOpen(false); await load();
    } catch (reason) { setError(reason.message); }
  }

  async function remove(track) {
    if (!window.confirm(`Delete or archive "${track.title}"?`)) return;
    try { await api(`/tracks/${track._id}`, { method: "DELETE" }); await load(); }
    catch (reason) { setError(reason.message); }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-sm font-bold uppercase tracking-wider text-indigo-600">Instructor studio</p><h1 className="mt-1 text-3xl font-black">Career tracks</h1><p className="mt-2 text-slate-600">Bundle your published courses at a track price.</p></div><button className="btn-primary" onClick={() => { setForm(initialForm); setEditing(""); setOpen(!open); }}>{open ? "Close builder" : "Build a track"}</button></div>
      <Notice>{error}</Notice>
      {open && <form className="panel space-y-4" onSubmit={save}>
        <h2 className="text-xl font-bold">{editing ? "Edit track" : "New career track"}</h2>
        <div className="grid gap-4 md:grid-cols-2">
          <label><span className="label">Track title</span><input className="field" minLength="3" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
          <label className="flex items-center gap-2 self-end rounded-xl border border-slate-200 p-3 text-sm"><input type="checkbox" checked={form.isFree} onChange={(e) => setForm({ ...form, isFree: e.target.checked, price: e.target.checked ? 0 : form.price || 1 })} />Free bundle</label>
          {!form.isFree && <label><span className="label">Bundle price (BDT)</span><input className="field" type="number" min="0.01" step="0.01" required value={form.bundlePrice} onChange={(e) => setForm({ ...form, bundlePrice: e.target.value, price: e.target.value })} /></label>}
          <label><span className="label">Target role</span><input className="field" value={form.targetRole} onChange={(e) => setForm({ ...form, targetRole: e.target.value })} placeholder="Junior Frontend Developer" /></label>
        </div>
        <label className="block"><span className="label">Description</span><textarea className="field" rows="3" minLength="20" required value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
        <ThumbnailUpload
          value={form.thumbnail}
          uploadUrl={editing ? `/tracks/${editing}/thumbnail` : "/uploads/thumbnail"}
          removeUrl={editing ? `/tracks/${editing}/thumbnail` : undefined}
          onChange={(thumbnail) => setForm({ ...form, thumbnail, thumbnailUrl: typeof thumbnail === "string" ? thumbnail : thumbnail.url })}
        />
        <div><span className="label">Published courses in this track</span><div className="grid gap-2 sm:grid-cols-2">{courses.map((course) => <label key={course._id} className="flex items-center gap-2 rounded-xl border border-slate-200 p-3 text-sm"><input type="checkbox" checked={form.courses.includes(course._id)} onChange={(e) => setForm({ ...form, courses: e.target.checked ? [...form.courses, course._id] : form.courses.filter((id) => id !== course._id) })} />{course.title}</label>)}{!courses.length && <p className="text-sm text-slate-500">You need a published course before building a publishable track.</p>}</div></div>
        <TrackCourseOrder courses={courses} selectedIds={form.courses} onChange={(courseIds) => setForm({ ...form, courses: courseIds })} />
        {form.courses.length > 0 && <div className="rounded-lg bg-slate-50 p-3 text-sm"><span className="font-semibold">Original total: BDT {originalTotal.toFixed(2)}</span><span className="mx-3">·</span><span className="font-semibold">Bundle: BDT {bundlePrice.toFixed(2)}</span><span className="mx-3">·</span><span className="font-semibold text-indigo-700">Discount: {discount}%</span>{bundleTooHigh && <p className="mt-2 font-semibold text-rose-700">Bundle price cannot exceed the course sum.</p>}</div>}
        <div className="flex gap-3"><button className="btn-primary" disabled={bundleTooHigh}>{editing ? "Save changes" : "Save draft"}</button><button type="button" className="btn-secondary" onClick={() => { setOpen(false); setEditing(""); }}>Cancel</button></div>
      </form>}
      {loading ? <div className="panel text-slate-500">Loading tracks…</div> : <div className="grid gap-4 md:grid-cols-2">{tracks.map((track) => <article key={track._id} className="panel">
        <div className="flex items-start justify-between gap-2"><h2 className="font-bold">{track.title}</h2><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold capitalize">{track.status}</span></div>
        <p className="mt-2 text-sm text-slate-600">{track.description}</p><p className="mt-2 text-sm font-semibold">{track.isFree ? "Free bundle" : `BDT ${track.price}`} · {track.courses.length} courses</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {["draft", "rejected", "published"].includes(track.status) && <button className="btn-secondary" onClick={() => edit(track)}>Edit</button>}
          {["draft", "rejected"].includes(track.status) && <button className="btn-primary" onClick={async () => { try { await api(`/tracks/${track._id}/publish`, { method: "POST" }); await load(); } catch (reason) { setError(reason.message); } }}>Publish</button>}
          <button className="btn-danger" onClick={() => remove(track)}>Delete / archive</button>
        </div>
      </article>)}</div>}
    </div>
  );
}
