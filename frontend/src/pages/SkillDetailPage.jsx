// ============================================================
// FILE: pages/SkillDetailPage.jsx
// PURPOSE: Skill Page linked from Module 2's AI Suggested Skills
// ============================================================

import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, BookOpen, Briefcase, Tag } from 'lucide-react';
import { api } from '../api/client';

export default function SkillDetailPage() {
  const { slug } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setNotFound(false);

    api
      .getSkillBySlug(slug, { signal: controller.signal })
      .then((res) => {
        if (!controller.signal.aborted) setData(res);
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setNotFound(true);
        setData(null);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [slug]);

  return (
    <main className="max-w-[1100px] mx-auto px-4 md:px-6 py-8 md:py-10 flex flex-col gap-6">
      <div>
        <Link
          to="/cv"
          className="inline-flex items-center gap-1.5 font-label text-label-md text-coral-accent hover:underline"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Back to CV Manager &amp; AI Analyzer</span>
        </Link>
      </div>

      {loading ? (
        <div className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-8 text-center font-body text-body-sm text-light-on-surface-variant">
          Loading skill details...
        </div>
      ) : notFound || !data?.skill ? (
        <div className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-8 flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <Tag className="w-5 h-5 text-coral-accent" aria-hidden="true" />
            <h1 className="font-headline text-headline-md text-light-on-surface capitalize">
              {String(slug || '').replace(/-/g, ' ')}
            </h1>
          </div>
          <p className="font-body text-body-md text-light-on-surface-variant">
            This suggested skill is not in the seeded SkillBridge catalog yet, so job/course links are not populated yet. You can still add it manually on your CV or browse courses below.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Link
              to="/courses"
              className="px-4 py-2 rounded bg-light-secondary text-light-on-secondary font-label text-label-md hover:opacity-90"
            >
              Browse Courses
            </Link>
            <Link
              to="/cv"
              className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-md text-light-on-surface"
            >
              Return to My CVs
            </Link>
          </div>
        </div>
      ) : (
        <>
          <section className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-6 flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-light-secondary-container text-light-on-secondary-container font-label text-label-sm uppercase">
                {data.skill.category || 'General'}
              </span>
              <span className="font-mono text-label-sm text-light-on-surface-variant">
                /{data.skill.slug}
              </span>
            </div>
            <h1 className="font-headline text-headline-lg text-light-on-surface">
              {data.skill.name}
            </h1>
            {data.skill.description && (
              <p className="font-body text-body-md text-light-on-surface-variant">
                {data.skill.description}
              </p>
            )}
            {data.skill.aliases?.length > 0 && (
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Also known as: {data.skill.aliases.join(', ')}
              </p>
            )}
          </section>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Related Open Jobs */}
            <section className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-5 flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <Briefcase className="w-4 h-4 text-coral-accent" aria-hidden="true" />
                <h2 className="font-title text-title-md text-light-on-surface">
                  Open Jobs Looking for {data.skill.name}
                </h2>
              </div>
              {!data.relatedJobs?.length ? (
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  No open jobs tagged with {data.skill.name} right now.
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {data.relatedJobs.map((job) => (
                    <li
                      key={job._id}
                      className="rounded border border-light-outline-variant bg-light-surface-container-low p-3"
                    >
                      <p className="font-body text-body-sm font-semibold text-light-on-surface">
                        {job.title}
                      </p>
                      <p className="font-body text-body-sm text-light-on-surface-variant">
                        {job.companyName || job.recruiterName || 'SkillBridge Employer'} •{' '}
                        {job.location}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Related Approved Courses */}
            <section className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-5 flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-coral-accent" aria-hidden="true" />
                <h2 className="font-title text-title-md text-light-on-surface">
                  Courses Teaching {data.skill.name}
                </h2>
              </div>
              {!data.relatedCourses?.length ? (
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  No approved courses tagged with {data.skill.name} yet.
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {data.relatedCourses.map((course) => (
                    <li
                      key={course._id}
                      className="rounded border border-light-outline-variant bg-light-surface-container-low p-3 flex items-center justify-between gap-3"
                    >
                      <div>
                        <p className="font-body text-body-sm font-semibold text-light-on-surface">
                          {course.title}
                        </p>
                        <p className="font-body text-body-sm text-light-on-surface-variant">
                          {course.level} • {course.isFree ? 'Free' : `BDT ${course.price}`}
                        </p>
                      </div>
                      <Link
                        to={`/courses/${course._id}`}
                        className="font-label text-label-md text-coral-accent hover:underline shrink-0"
                      >
                        View
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}
    </main>
  );
}
