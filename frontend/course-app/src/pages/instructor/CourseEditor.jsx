import { useEffect, useState } from "react";
import { api, jsonBody } from "../../api";
import Notice from "../../components/Notice";
import ThumbnailUpload from "../../components/ThumbnailUpload";

const blank = {
  title: "", description: "", level: "beginner", skills: [], thumbnailUrl: "",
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

  useEffect(() => {
    api("/skills").then((data) => setSkills(data.skills)).catch((reason) => setError(reason.message));
  }, []);

  function setField(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
  }
  function setSection(index, values) {
    setForm((current) => ({ ...current, sections: current.sections.map((section, at) => at === index ? { ...section, ...values } : section) }));
  }
  function setLesson(sectionIndex, lessonIndex, values) {
    setForm((current) => ({
      ...current,
      sections: current.sections.map((section, i) => i !== sectionIndex ? section : ({
        ...section,
        lessons: section.lessons.map((lesson, j) => j === lessonIndex ? { ...lesson, ...values } : lesson),
      })),
    }));
  }

  function addSection() {
    setForm((current) => ({ ...current, sections: [...current.sections, { title: "", order: current.sections.length, lessons: [] }] }));
  }
  function addLesson(sectionIndex) {
    setSection(sectionIndex, {
      lessons: [...form.sections[sectionIndex].lessons, {
        title: "", type: "video", videoUrl: "", textContent: "", attachments: [],
        durationMinutes: 0, order: form.sections[sectionIndex].lessons.length, isPreview: false,
      }],
    });
  }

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
      onSaved({ submitted: response.course.status === "pending" });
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
          <p className="mt-1 text-sm text-slate-500">{course?.status === "approved" ? "Saving changes submits the updated course for review." : "Save draft preserves unfinished sections and lessons in Your courses → Drafts. To submit for approval, give every section a title and every lesson a title and content."}</p>
        </div>
        {course?.status === "approved" && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">Changes to a published course go back into review and the updated version is hidden from the catalog until approved.</p>}
        <button className="btn-secondary" type="button" onClick={onCancel}>Close</button>
      </div>
      <Notice>{error}</Notice>
      <div className="grid gap-4 md:grid-cols-2">
        <label><span className="label">Course title</span><input className={inputClass} required minLength="3" maxLength="180" value={form.title} onChange={(e) => setField("title", e.target.value)} /></label>
        <label><span className="label">Level</span><select className={inputClass} value={form.level} onChange={(e) => setField("level", e.target.value)}>{["beginner", "intermediate", "advanced", "all-levels"].map((item) => <option key={item} value={item}>{item.replace("-", " ")}</option>)}</select></label>
      </div>
      <label className="block"><span className="label">Description</span><textarea className={inputClass} rows="4" required minLength="20" maxLength="10000" value={form.description} onChange={(e) => setField("description", e.target.value)} /></label>
      <div>
        <span className="label">Skills taught</span>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {skills.map((skill) => <label key={skill._id} className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm"><input type="checkbox" checked={form.skills.includes(skill._id)} onChange={(e) => setField("skills", e.target.checked ? [...form.skills, skill._id] : form.skills.filter((id) => id !== skill._id))} />{skill.name}</label>)}
          {!skills.length && <p className="text-sm text-amber-700">No skills are available, so this course cannot be saved yet. Seed the local demo skills with <code className="rounded bg-slate-100 px-1">npm --prefix server run seed:dev</code>, or add skills to the shared Skill collection.</p>}
        </div>
      </div>
      <ThumbnailUpload value={form.thumbnailUrl} onChange={(value) => setField("thumbnailUrl", value)} />
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="flex items-center gap-2 rounded-xl border border-slate-200 p-3 text-sm font-medium"><input type="checkbox" checked={form.isFree} onChange={(e) => setForm((current) => ({ ...current, isFree: e.target.checked, price: e.target.checked ? 0 : current.price || 1 }))} />This course is free</label>
        {!form.isFree && <label><span className="label">Price (BDT)</span><input className={inputClass} type="number" min="0.01" step="0.01" required value={form.price} onChange={(e) => setField("price", e.target.value)} /></label>}
      </div>

      <div className="space-y-4 border-t border-slate-200 pt-5">
        <div className="flex items-center justify-between"><h3 className="text-lg font-bold">Sections and lessons</h3><button className="btn-secondary" type="button" onClick={addSection}>Add section</button></div>
        {form.sections.map((section, sectionIndex) => (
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
      <div className="flex flex-wrap gap-3 border-t border-slate-200 pt-4">
        {course?.status !== "approved" && <button className="btn-secondary" disabled={saving} onClick={() => save(false)}>{saving ? "Saving…" : "Save draft"}</button>}
        <button className="btn-primary" disabled={saving} onClick={() => save(true)}>{saving ? "Sending to admin…" : course?.status === "approved" ? "Save changes and submit to admin" : "Submit to admin for approval"}</button>
      </div>
    </div>
  );
}

function AttachmentEditor({ attachments, onChange }) {
  const value = attachments.map((attachment) => `${attachment.name}|${attachment.url}`).join("\n");
  return <textarea className="field mt-2" rows="3" placeholder={"Attachment title|https://file-url\nOne attachment per line"} value={value} onChange={(event) => onChange(event.target.value.split("\n").filter(Boolean).map((line) => {
    const [name, ...url] = line.split("|");
    return { name: name.trim(), url: url.join("|").trim() };
  }))} />;
}
