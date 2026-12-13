import { useEffect, useRef, useState } from "react";
import { DndContext, DragOverlay, PointerSensor, KeyboardSensor, useSensor, useSensors, useDroppable, closestCorners } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy, arrayMove } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import axios from "axios";
import { api, jsonBody } from "../../api";
import Notice from "../../components/Notice";
import ThumbnailUpload from "../../components/ThumbnailUpload";

const blank = {
  title: "", description: "", level: "beginner", skills: [], thumbnail: { url: "", publicId: null }, thumbnailUrl: "",
  price: 0, isFree: true, sections: [],
};
const inputClass = "field";

function validateCourseForm(form, submitForApproval) {
  const issues = [];
  if (form.title.trim().length < 3) issues.push("Enter a course title with at least 3 characters.");
  if (form.title.trim().length > 180) issues.push("Course title must be 180 characters or fewer.");
  if (form.description.trim().length < 20) issues.push("Enter a description with at least 20 characters.");
  if (form.skills.length === 0) issues.push("Select at least one skill taught by this course.");
  if (!form.isFree && (!Number.isFinite(Number(form.price)) || Number(form.price) <= 0)) {
    issues.push("Enter a course price greater than BDT 0, or mark the course as free.");
  }

  if (submitForApproval) {
    if (form.sections.length === 0) issues.push("Add at least one section before submitting.");
    form.sections.forEach((section, sectionIndex) => {
      const location = `Section ${sectionIndex + 1}`;
      if (!section.title.trim()) issues.push(`${location} needs a title.`);
      if (section.lessons.length === 0) issues.push(`${location} needs at least one lesson.`);
      section.lessons.forEach((lesson, lessonIndex) => {
        const lessonLocation = `${location}, lesson ${lessonIndex + 1}`;
        if (!lesson.title.trim()) issues.push(`${lessonLocation} needs a title.`);
        if (lesson.type === "video" && !lesson.videoUrl.trim()) issues.push(`${lessonLocation} needs a video URL.`);
        if (lesson.type === "text" && !lesson.textContent.trim()) issues.push(`${lessonLocation} needs lesson text.`);
        if (lesson.type === "attachments" && (
          lesson.attachments.length === 0 ||
          lesson.attachments.some((attachment) => !attachment.name.trim() || !attachment.url.trim())
        )) issues.push(`${lessonLocation} needs an attachment name and URL.`);
      });
    });
  }
  return issues;
}

function normalizedCourse(course) {
  return {
    ...blank,
    ...course,
    thumbnail: course.thumbnail?.url
      ? course.thumbnail
      : { url: course.thumbnailUrl || "", publicId: null },
    thumbnailUrl: course.thumbnail?.url || course.thumbnailUrl || "",
    skills: (course.skills || []).map((skill) => String(skill._id || skill)),
    sections: (course.sections || []).map((section) => ({
      ...section,
      lessons: (section.lessons || []).map((lesson) => ({ ...lesson, attachments: lesson.attachments || [] })),
    })),
  };
}

export default function CourseEditor({ course, onSaved, onCancel }) {
  const [form, setForm] = useState(course ? normalizedCourse(course) : blank);
  const [skills, setSkills] = useState([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState("details");
  const [saveState, setSaveState] = useState("Saved");
  const [dirty, setDirty] = useState(false);
  const initialSaveRef = useRef(true);

  useEffect(() => {
    api("/skills").then((data) => setSkills(data.skills)).catch((reason) => setError(reason.message));
  }, []);

  useEffect(() => {
    if (!course || !dirty) return;
    const timer = window.setTimeout(async () => {
      setSaveState("Saving...");
      try {
        const payload = {
          ...form,
          price: form.isFree ? 0 : Number(form.price),
          submitForApproval: false,
          skills: form.skills,
          sections: form.sections.map((section, sectionIndex) => ({
            title: section.title,
            order: sectionIndex,
            lessons: section.lessons.map((lesson, lessonIndex) => ({ ...lesson, order: lessonIndex, durationMinutes: Number(lesson.durationMinutes || 0) })),
          })),
        };
        await api(`/courses/${course._id}`, { method: "PUT", body: jsonBody(payload) });
        setDirty(false);
        setSaveState("Saved");
      } catch (reason) {
        setSaveState("Save failed");
      }
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [form, course, dirty]);

  useEffect(() => {
    if (!dirty) return undefined;
    const handler = (event) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  function setField(key, value) {
    setDirty(true);
    setSaveState("Unsaved");
    setForm((current) => ({ ...current, [key]: value }));
  }
  function setSection(index, values) {
    setDirty(true);
    setSaveState("Unsaved");
    setForm((current) => ({ ...current, sections: current.sections.map((section, at) => at === index ? { ...section, ...values } : section) }));
  }
  function setLesson(sectionIndex, lessonIndex, values) {
    setDirty(true);
    setSaveState("Unsaved");
    setForm((current) => ({
      ...current,
      sections: current.sections.map((section, i) => i !== sectionIndex ? section : ({
        ...section,
        lessons: section.lessons.map((lesson, j) => j === lessonIndex ? { ...lesson, ...values } : lesson),
      })),
    }));
  }

  function addSection() {
    setDirty(true);
    setSaveState("Unsaved");
    setForm((current) => ({ ...current, sections: [...current.sections, { _id: `local-section-${crypto.randomUUID()}`, title: "", order: current.sections.length, lessons: [] }] }));
  }
  function addLesson(sectionIndex) {
    setSection(sectionIndex, {
      lessons: [...form.sections[sectionIndex].lessons, {
        _id: `local-lesson-${crypto.randomUUID()}`, title: "", type: "video", videoUrl: "", textContent: "", attachments: [],
        durationMinutes: 0, order: form.sections[sectionIndex].lessons.length, isPreview: false,
      }],
    });
  }

  const reviewIssues = validateCourseForm(form, true);

  async function save(submitForApproval = false) {
    setError("");
    const issues = validateCourseForm(form, submitForApproval);
    if (issues.length) {
      setError(issues.join(" "));
      return;
    }
    setSaving(true);
    try {
      const payload = {
        ...form,
        price: form.isFree ? 0 : Number(form.price),
        submitForApproval,
        skills: form.skills,
        sections: form.sections.map((section, sectionIndex) => ({
          title: section.title, order: sectionIndex,
          lessons: section.lessons.map((lesson, lessonIndex) => ({ ...lesson, order: lessonIndex, durationMinutes: Number(lesson.durationMinutes || 0) })),
        })),
      };
      const response = course
        ? await api(`/courses/${course._id}`, { method: "PUT", body: jsonBody(payload) })
        : await api("/courses", { method: "POST", body: jsonBody(payload) });
      onSaved({ status: response.course.status, submitted: response.course.status === "pending_approval" });
    } catch (reason) {
      setError(reason.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="panel space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">{course ? "Edit course" : "Create a course"}</h2>
          <p className="mt-1 text-sm text-slate-500">{course?.status === "published" ? "Saving changes updates the published course without removing it from the catalog." : "Save draft preserves unfinished sections and lessons in Your courses → Drafts. To submit for approval, give every section a title and every lesson a title and content."}</p>
        </div>
        {course?.status === "published" && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">This course stays published while you edit it.</p>}
        <button className="btn-secondary" type="button" onClick={onCancel}>Close</button>
      </div>
      <Notice>{error}</Notice>
      <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex flex-wrap gap-2">{[
        ["details", "Details"], ["curriculum", "Curriculum"], ["pricing", "Pricing"], ["review", "Review & Submit"]
      ].map(([id, label]) => <button key={id} type="button" className={`rounded-lg px-3 py-2 text-sm font-bold ${activeTab === id ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-700"}`} onClick={() => setActiveTab(id)}>{label}</button>)}</div><span className="text-xs font-semibold text-slate-500">{saveState}</span></div>
      <div className={activeTab === "details" ? "grid gap-4 md:grid-cols-2" : "hidden"}>
        <label><span className="label">Course title</span><input className={inputClass} required minLength="3" maxLength="180" value={form.title} onChange={(e) => setField("title", e.target.value)} /></label>
        <label><span className="label">Level</span><select className={inputClass} value={form.level} onChange={(e) => setField("level", e.target.value)}>{["beginner", "intermediate", "advanced", "all-levels"].map((item) => <option key={item} value={item}>{item.replace("-", " ")}</option>)}</select></label>
      </div>
      <div className={activeTab === "details" ? "block" : "hidden"}><label className="block"><span className="label">Description</span><textarea className={inputClass} rows="4" required minLength="20" maxLength="10000" value={form.description} onChange={(e) => setField("description", e.target.value)} /></label>
      <div>
        <span className="label">Skills taught</span>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {skills.map((skill) => <label key={skill._id} className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm"><input type="checkbox" checked={form.skills.includes(skill._id)} onChange={(e) => setField("skills", e.target.checked ? [...form.skills, skill._id] : form.skills.filter((id) => id !== skill._id))} />{skill.name}</label>)}
          {!skills.length && <p className="text-sm text-amber-700">No skills are available, so this course cannot be saved yet. Seed the local demo skills with <code className="rounded bg-slate-100 px-1">npm --prefix server run seed:dev</code>, or add skills to the shared Skill collection.</p>}
        </div>
      </div>
      <ThumbnailUpload
        value={form.thumbnail}
        uploadUrl={course ? `/courses/${course._id}/thumbnail` : "/uploads/thumbnail"}
        removeUrl={course ? `/courses/${course._id}/thumbnail` : undefined}
        onChange={(thumbnail) => setForm((current) => ({ ...current, thumbnail, thumbnailUrl: typeof thumbnail === "string" ? thumbnail : thumbnail.url }))}
      />
      </div>
      <div className={activeTab === "pricing" ? "grid gap-4 sm:grid-cols-2" : "hidden"}>
        <label className="flex items-center gap-2 rounded-xl border border-slate-200 p-3 text-sm font-medium"><input type="checkbox" checked={form.isFree} onChange={(e) => setForm((current) => ({ ...current, isFree: e.target.checked, price: e.target.checked ? 0 : current.price || 1 }))} />This course is free</label>
        {!form.isFree && <label><span className="label">Price (BDT)</span><input className={inputClass} type="number" min="0.01" step="0.01" required value={form.price} onChange={(e) => setField("price", e.target.value)} /></label>}
      </div>

      <div className={activeTab === "curriculum" ? "space-y-4 border-t border-slate-200 pt-5" : "hidden"}>
        <div className="flex items-center justify-between"><h3 className="text-lg font-bold">Sections and lessons</h3><button className="btn-secondary" type="button" onClick={addSection}>Add section</button></div>
        <CurriculumBuilder
          courseId={course?._id}
          sections={form.sections}
          onChange={(sections) => setField("sections", sections)}
          setSection={setSection}
          setLesson={setLesson}
          addLesson={addLesson}
          addSection={addSection}
          inputClass={inputClass}
          AttachmentEditor={AttachmentEditor}
        />
        {false && form.sections.map((section, sectionIndex) => (
          <section key={section._id || sectionIndex} className="rounded-xl border border-slate-200 p-4">
            <div className="flex gap-2">
              <input className={inputClass} aria-label={`Section ${sectionIndex + 1} title`} placeholder="Section title" value={section.title} onChange={(e) => setSection(sectionIndex, { title: e.target.value })} />
              <button className="btn-danger" type="button" onClick={() => setField("sections", form.sections.filter((_, i) => i !== sectionIndex))}>Remove</button>
            </div>
            <div className="mt-3 space-y-3">
              {section.lessons.map((lesson, lessonIndex) => (
                <div key={lesson._id || lessonIndex} className="rounded-xl bg-slate-50 p-3">
                  <div className="grid gap-2 sm:grid-cols-[1fr_150px_auto]">
                    <input className={inputClass} aria-label="Lesson title" placeholder="Lesson title" value={lesson.title} onChange={(e) => setLesson(sectionIndex, lessonIndex, { title: e.target.value })} />
                    <select className={inputClass} aria-label="Lesson type" value={lesson.type} onChange={(e) => setLesson(sectionIndex, lessonIndex, { type: e.target.value })}>{["video", "text", "attachments"].map((type) => <option key={type}>{type}</option>)}</select>
                    <button className="btn-secondary" type="button" onClick={() => setSection(sectionIndex, { lessons: section.lessons.filter((_, i) => i !== lessonIndex) })}>Remove</button>
                  </div>
                  {lesson.type === "video" && <input className={`${inputClass} mt-2`} placeholder="Video URL (https://…)" value={lesson.videoUrl} onChange={(e) => setLesson(sectionIndex, lessonIndex, { videoUrl: e.target.value })} />}
                  {lesson.type === "text" && <textarea className={`${inputClass} mt-2`} rows="3" placeholder="Lesson text" value={lesson.textContent} onChange={(e) => setLesson(sectionIndex, lessonIndex, { textContent: e.target.value })} />}
                  {lesson.type === "attachments" && <AttachmentEditor attachments={lesson.attachments} onChange={(attachments) => setLesson(sectionIndex, lessonIndex, { attachments })} />}
                  <div className="mt-2 flex flex-wrap items-center gap-4">
                    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={lesson.isPreview} onChange={(e) => setLesson(sectionIndex, lessonIndex, { isPreview: e.target.checked })} />Free preview</label>
                    <label className="flex items-center gap-2 text-sm">Duration (min)<input className="field w-24" type="number" min="0" value={lesson.durationMinutes || 0} onChange={(e) => setLesson(sectionIndex, lessonIndex, { durationMinutes: e.target.value })} /></label>
                  </div>
                </div>
              ))}
              <button className="btn-secondary" type="button" onClick={() => addLesson(sectionIndex)}>Add lesson</button>
            </div>
          </section>
        ))}
        {!form.sections.length && <p className="text-sm text-slate-500">Create sections and add video, text, or attachment lessons.</p>}
      </div>
      <div className={activeTab === "review" ? "space-y-4 border-t border-slate-200 pt-5" : "hidden"}><CourseReviewChecklist form={form} setActiveTab={setActiveTab} /></div>
      <div className="flex flex-wrap gap-3 border-t border-slate-200 pt-4">
        {course?.status !== "published" && <button className="btn-secondary" disabled={saving} onClick={() => save(false)}>{saving ? "Saving…" : "Save draft"}</button>}
        <button className="btn-primary" disabled={saving || reviewIssues.length > 0} onClick={() => save(true)}>{saving ? "Sending to admin…" : course?.status === "published" ? "Save changes and submit to admin" : "Submit to admin for approval"}</button>
      </div>
    </div>
  );
}

function CourseReviewChecklist({ form, setActiveTab }) {
  const items = [];
  if (form.title.trim().length < 3) items.push(["Details", "details", "Add a course title"]);
  if (form.description.trim().length < 20) items.push(["Details", "details", "Add a course description"]);
  if (!form.level) items.push(["Details", "details", "Select a course level"]);
  if (!form.skills.length) items.push(["Details", "details", "Select at least one skill"]);
  if (!(form.thumbnail?.url || form.thumbnailUrl)) items.push(["Details", "details", "Add a thumbnail"]);
  if (!form.sections.length) items.push(["Curriculum", "curriculum", "Add at least one section"]);
  form.sections.forEach((section, sectionIndex) => {
    if (!section.title?.trim()) items.push(["Curriculum", "curriculum", `Section ${sectionIndex + 1} needs a title`]);
    if (!section.lessons?.length) items.push(["Curriculum", "curriculum", `Section ${sectionIndex + 1} needs a lesson`]);
    section.lessons?.forEach((lesson, lessonIndex) => {
      if (!lesson.title?.trim()) items.push(["Curriculum", "curriculum", `Section ${sectionIndex + 1}, lesson ${lessonIndex + 1} needs a title`]);
      if (lesson.type === "video" && !lesson.videoUrl?.trim()) items.push(["Curriculum", "curriculum", `Section ${sectionIndex + 1}, lesson ${lessonIndex + 1} needs video content`]);
      if (lesson.type === "text" && !lesson.textContent?.trim()) items.push(["Curriculum", "curriculum", `Section ${sectionIndex + 1}, lesson ${lessonIndex + 1} needs text content`]);
      if (lesson.type === "attachments" && !lesson.attachments?.length) items.push(["Curriculum", "curriculum", `Section ${sectionIndex + 1}, lesson ${lessonIndex + 1} needs an attachment`]);
    });
  });
  if (!form.isFree && (!Number.isFinite(Number(form.price)) || Number(form.price) <= 0)) items.push(["Pricing", "pricing", "Enter a valid paid course price"]);
  if (form.isFree && Number(form.price) !== 0) items.push(["Pricing", "pricing", "Free courses must use price 0"]);
  return <div className="space-y-2"><h3 className="text-lg font-bold">Submission checklist</h3>{items.length ? items.map(([tab, id, text], index) => <button type="button" key={`${text}-${index}`} className="flex w-full items-center justify-between rounded-lg bg-rose-50 px-3 py-2 text-left text-sm text-rose-800" onClick={() => setActiveTab(id)}><span>{text}</span><span>{tab} →</span></button>) : <div className="rounded-lg bg-emerald-50 px-3 py-3 text-sm font-semibold text-emerald-800">All submission requirements pass.</div>}</div>;
}

function LessonVideoUpload({ lesson, onChange }) {
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  async function upload(file) {
    if (!file) return;
    setError("");
    if (!["video/mp4", "video/webm", "video/quicktime", "video/x-m4v"].includes(file.type)) {
      setError("Only MP4, WebM, MOV, or M4V videos are allowed.");
      return;
    }
    if (file.size > Number(import.meta.env.VITE_LESSON_VIDEO_MAX_MB || 200) * 1024 * 1024) {
      setError(`Video must be smaller than ${import.meta.env.VITE_LESSON_VIDEO_MAX_MB || 200} MB.`);
      return;
    }
    const form = new FormData(); form.append("file", file);
    try {
      const devUser = JSON.parse(localStorage.getItem("skillbridge_dev_role") || "null");
      const headers = devUser?._id ? { "x-dev-user-id": devUser._id } : {};
      const base = import.meta.env.VITE_API_BASE_URL || import.meta.env.VITE_API_URL || "http://localhost:5001/api";
      const response = await axios.post(`${base}/uploads/lesson-video`, form, { headers, onUploadProgress: (event) => event.total && setProgress(Math.round(event.loaded / event.total * 100)) });
      onChange({ videoUrl: response.data.video.url, videoPublicId: response.data.video.publicId, durationMinutes: response.data.video.durationMinutes || 0 });
    } catch (reason) { setError(reason.response?.data?.message || reason.message); }
  }
  return <div className="mt-2 space-y-2"><button type="button" className="btn-secondary" onClick={() => document.getElementById(`video-${lesson._id || lessonIndex}`)?.click()}>Upload from computer</button><input id={`video-${lesson._id || lessonIndex}`} type="file" accept="video/mp4,video/webm,video/quicktime,.mov" className="hidden" onChange={(event) => upload(event.target.files?.[0])} /><input className="field" placeholder="Or paste YouTube, Vimeo, or direct video URL" value={lesson.videoUrl || ""} onChange={(event) => onChange({ videoUrl: event.target.value, videoPublicId: null })} />{progress > 0 && progress < 100 && <div className="h-2 rounded-full bg-slate-200"><div className="h-full rounded-full bg-indigo-600" style={{ width: `${progress}%` }} /></div>}{error && <p className="text-sm text-rose-700">{error}</p>}</div>;
}

function LessonAttachmentUpload({ attachments = [], onChange }) {
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  async function upload(files) {
    if (!files?.length) return;
    setError("");
    const list = [...files];
    if (list.some((file) => file.size > 20 * 1024 * 1024)) { setError("Each attachment must be smaller than 20 MB."); return; }
    const form = new FormData(); list.forEach((file) => form.append("files", file));
    try {
      const devUser = JSON.parse(localStorage.getItem("skillbridge_dev_role") || "null");
      const headers = devUser?._id ? { "x-dev-user-id": devUser._id } : {};
      const base = import.meta.env.VITE_API_BASE_URL || import.meta.env.VITE_API_URL || "http://localhost:5001/api";
      const response = await axios.post(`${base}/uploads/lesson-attachments`, form, { headers, onUploadProgress: (event) => event.total && setProgress(Math.round(event.loaded / event.total * 100)) });
      onChange([...attachments, ...response.data.attachments]);
    } catch (reason) { setError(reason.response?.data?.message || reason.message); }
  }
  return <div className="mt-2 space-y-2"><input type="file" multiple accept="application/pdf,.zip,.docx,.pptx,image/png,image/jpeg" onChange={(event) => upload(event.target.files)} />{progress > 0 && progress < 100 && <div className="h-2 rounded-full bg-slate-200"><div className="h-full rounded-full bg-indigo-600" style={{ width: `${progress}%` }} /></div>}<div className="space-y-1">{attachments.map((item, index) => <div key={item.publicId || index} className="flex items-center justify-between rounded-lg bg-white px-3 py-2 text-sm"><span>{item.name} · {item.size ? `${Math.ceil(item.size / 1024)} KB` : ""}</span><button type="button" className="text-rose-700" onClick={() => onChange(attachments.filter((_, at) => at !== index))}>Remove</button></div>)}</div>{error && <p className="text-sm text-rose-700">{error}</p>}</div>;
}

function SortableLesson({ lesson, lessonIndex, sectionIndex, setLesson, setSection, onRemoveLesson, inputClass, AttachmentEditor }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: String(lesson._id || `lesson-${sectionIndex}-${lessonIndex}`), data: { type: "lesson" } });
  const id = String(lesson._id || `lesson-${sectionIndex}-${lessonIndex}`);
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.45 : 1 }} className="rounded-xl bg-slate-50 p-3">
      <div className="grid gap-2 sm:grid-cols-[28px_1fr_150px_auto]">
        <button type="button" className="cursor-grab rounded-md px-1 py-2 text-slate-500" aria-label={`Drag lesson ${lessonIndex + 1}`} {...attributes} {...listeners}>::</button>
        <input className={inputClass} aria-label="Lesson title" placeholder="Lesson title" value={lesson.title} onChange={(e) => setLesson(sectionIndex, lessonIndex, { title: e.target.value })} />
        <select className={inputClass} aria-label="Lesson type" value={lesson.type} onChange={(e) => setLesson(sectionIndex, lessonIndex, { type: e.target.value })}>{["video", "text", "attachments"].map((type) => <option key={type}>{type}</option>)}</select>
        <button className="btn-secondary" type="button" onClick={onRemoveLesson}>Remove</button>
      </div>
      {lesson.type === "video" && <LessonVideoUpload lesson={lesson} onChange={(values) => setLesson(sectionIndex, lessonIndex, values)} />}
      {lesson.type === "text" && <div className="mt-2 grid gap-2 md:grid-cols-2"><textarea className={inputClass} rows="8" placeholder="Write Markdown or rich text" value={lesson.textContent} onChange={(e) => setLesson(sectionIndex, lessonIndex, { textContent: e.target.value })} /><div className="min-h-32 rounded-xl bg-white p-3 text-sm whitespace-pre-wrap">{lesson.textContent || "Preview appears here"}</div></div>}
      {lesson.type === "attachments" && <LessonAttachmentUpload attachments={lesson.attachments} onChange={(attachments) => setLesson(sectionIndex, lessonIndex, { attachments })} />}
      <div className="mt-2 flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={lesson.isPreview} onChange={(e) => setLesson(sectionIndex, lessonIndex, { isPreview: e.target.checked })} />Free preview</label>
        <label className="flex items-center gap-2 text-sm">Duration (min)<input className="field w-24" type="number" min="0" value={lesson.durationMinutes || 0} onChange={(e) => setLesson(sectionIndex, lessonIndex, { durationMinutes: e.target.value })} /></label>
      </div>
    </div>
  );
}

function SortableSection({ section, sectionIndex, setSection, setLesson, addLesson, inputClass, AttachmentEditor, onRemoveSection }) {
  const sectionId = String(section._id || `section-${sectionIndex}`);
  const lessonIds = section.lessons.map((lesson, index) => String(lesson._id || `lesson-${sectionIndex}-${index}`));
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: sectionId, data: { type: "section" } });
  const { setNodeRef: setDropRef, isOver } = useDroppable({ id: `drop-${sectionId}`, data: { type: "section-drop", sectionId } });

  return (
    <section ref={(node) => { setNodeRef(node); setDropRef(node); }} style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.45 : 1 }} className={`rounded-xl border p-4 ${isOver ? "border-indigo-500 bg-indigo-50/30" : "border-slate-200"}`}>
      <div className="flex gap-2">
        <button type="button" className="cursor-grab rounded-md px-2 py-2 text-slate-500" aria-label={`Drag section ${sectionIndex + 1}`} {...attributes} {...listeners}>::</button>
        <input className={inputClass} aria-label={`Section ${sectionIndex + 1} title`} placeholder="Section title" value={section.title} onChange={(e) => setSection(sectionIndex, { title: e.target.value })} />
        <button className="btn-danger" type="button" onClick={onRemoveSection}>Remove</button>
      </div>
      <SortableContext items={lessonIds} strategy={verticalListSortingStrategy}>
        <div className="mt-3 space-y-3">
          {section.lessons.map((lesson, lessonIndex) => (
            <SortableLesson key={String(lesson._id || `lesson-${sectionIndex}-${lessonIndex}`)} lesson={lesson} lessonIndex={lessonIndex} sectionIndex={sectionIndex} setLesson={setLesson} setSection={setSection} onRemoveLesson={() => setSection(sectionIndex, { lessons: section.lessons.filter((_, index) => index !== lessonIndex) })} inputClass={inputClass} AttachmentEditor={AttachmentEditor} />
          ))}
        </div>
      </SortableContext>
      <button className="btn-secondary mt-3" type="button" onClick={() => addLesson(sectionIndex)}>Add lesson</button>
    </section>
  );
}

function CurriculumBuilder({ courseId, sections, onChange, setSection, setLesson, addLesson, inputClass, AttachmentEditor }) {
  const [active, setActive] = useState(null);
  const [toast, setToast] = useState("");
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  function findLessonLocation(nextSections, lessonId) {
    for (let sectionIndex = 0; sectionIndex < nextSections.length; sectionIndex += 1) {
      const lessonIndex = nextSections[sectionIndex].lessons.findIndex((lesson, index) => String(lesson._id || `lesson-${sectionIndex}-${index}`) === lessonId);
      if (lessonIndex >= 0) return { sectionIndex, lessonIndex };
    }
    return null;
  }

  async function persist(nextSections, previousSections) {
    if (!courseId) return;
    const payload = { sections: nextSections.map((section, sectionIndex) => ({ sectionId: String(section._id), lessonIds: section.lessons.map((lesson) => String(lesson._id)) })) };
    try {
      await api(`/courses/${courseId}/curriculum/reorder`, { method: "PATCH", body: jsonBody(payload) });
    } catch (reason) {
      onChange(previousSections);
      setToast(reason.message || "Could not save the new order.");
    }
  }

  function handleDragStart(event) {
    setActive(event.active.data.current?.type === "section"
      ? { type: "section", title: sections.find((section, index) => String(section._id || `section-${index}`) === String(event.active.id))?.title }
      : { type: "lesson", title: "Lesson" });
  }

  function handleDragEnd(event) {
    setActive(null);
    if (!event.over || event.active.id === event.over.id) return;

    const previous = sections.map((section) => ({ ...section, lessons: section.lessons.map((lesson) => ({ ...lesson })) }));
    const activeId = String(event.active.id);
    const overId = String(event.over.id);

    if (event.active.data.current?.type === "section") {
      const oldIndex = sections.findIndex((section, index) => String(section._id || `section-${index}`) === activeId);
      const newIndex = sections.findIndex((section, index) => String(section._id || `section-${index}`) === overId.replace(/^drop-/, ""));
      if (oldIndex >= 0 && newIndex >= 0) {
        const next = arrayMove(sections, oldIndex, newIndex).map((section, index) => ({ ...section, order: index }));
        onChange(next);
        persist(next, previous);
      }
      return;
    }

    const next = sections.map((section) => ({ ...section, lessons: [...section.lessons] }));
    const source = findLessonLocation(next, activeId);
    if (!source) return;

    let destinationSectionIndex = -1;
    let destinationLessonIndex = -1;
    if (overId.startsWith("drop-")) {
      destinationSectionIndex = next.findIndex((section, index) => `drop-${String(section._id || `section-${index}`)}` === overId);
      destinationLessonIndex = next[destinationSectionIndex]?.lessons.length || 0;
    } else {
      for (let sectionIndex = 0; sectionIndex < next.length; sectionIndex += 1) {
        const lessonIndex = next[sectionIndex].lessons.findIndex((lesson, index) => String(lesson._id || `lesson-${sectionIndex}-${index}`) === overId);
        if (lessonIndex >= 0) {
          destinationSectionIndex = sectionIndex;
          destinationLessonIndex = lessonIndex;
          break;
        }
      }
    }
    if (destinationSectionIndex < 0) return;

    const [moved] = next[source.sectionIndex].lessons.splice(source.lessonIndex, 1);
    next[destinationSectionIndex].lessons.splice(destinationLessonIndex, 0, moved);
    next.forEach((section, sectionIndex) => {
      section.order = sectionIndex;
      section.lessons.forEach((lesson, lessonIndex) => { lesson.order = lessonIndex; });
    });
    onChange(next);
    if (courseId) persist(next, previous);
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCorners} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
      <SortableContext items={sections.map((section, index) => String(section._id || `section-${index}`))} strategy={verticalListSortingStrategy}>
        <div className="space-y-3">
          {sections.map((section, sectionIndex) => (
            <SortableSection
              key={String(section._id || `section-${sectionIndex}`)}
              section={section}
              sectionIndex={sectionIndex}
              setSection={setSection}
              setLesson={setLesson}
              addLesson={addLesson}
              inputClass={inputClass}
              AttachmentEditor={AttachmentEditor}
              onRemoveSection={() => onChange(sections.filter((_, index) => index !== sectionIndex))}
            />
          ))}
        </div>
      </SortableContext>
      <DragOverlay>{active ? <div className="rounded-xl border border-indigo-300 bg-white px-4 py-3 text-sm font-bold shadow-xl">{active.title || "Moving item"}</div> : null}</DragOverlay>
      {toast && <button type="button" className="mt-3 rounded-lg bg-rose-100 px-3 py-2 text-sm font-semibold text-rose-800" onClick={() => setToast("")}>Reorder failed: {toast}</button>}
    </DndContext>
  );
}

function AttachmentEditor({ attachments, onChange }) {
  const value = attachments.map((attachment) => `${attachment.name}|${attachment.url}`).join("\n");
  return <textarea className="field mt-2" rows="3" placeholder={"Attachment title|https://file-url\nOne attachment per line"} value={value} onChange={(event) => onChange(event.target.value.split("\n").filter(Boolean).map((line) => {
    const [name, ...url] = line.split("|");
    return { name: name.trim(), url: url.join("|").trim() };
  }))} />;
}
