import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildThreadEditPayload,
  getCourseCatalogStatus,
  getForumCategoryLabel,
  getForumCourseDisplay,
} from '../src/utils/forumCourseHelpers.js';

describe('Phase 6 Forum Live Course Helpers', () => {
  it('distinguishes metadata errors from empty published course catalogs', () => {
    assert.equal(getCourseCatalogStatus({ loading: true, error: '', courses: [] }), 'loading');
    assert.equal(
      getCourseCatalogStatus({ loading: false, error: 'Database unavailable', courses: [] }),
      'error'
    );
    assert.equal(getCourseCatalogStatus({ loading: false, error: '', courses: [] }), 'empty');
    assert.equal(
      getCourseCatalogStatus({
        loading: false,
        error: '',
        courses: [{ _id: 'c1', title: 'Live Course', isAvailable: true }],
      }),
      'ready'
    );
  });

  it('formats available course links, unavailable historical courses, and legacy demo labels accurately', () => {
    assert.equal(getForumCategoryLabel({ category: 'course' }), 'Course Q&A');

    const live = getForumCourseDisplay({
      _id: 'course-123',
      title: 'Production React',
      status: 'approved',
      isAvailable: true,
      isDemo: false,
    });
    assert.deepEqual(live, {
      isLinkable: true,
      to: '/courses/course-123',
      label: 'Production React',
    });

    const archived = getForumCourseDisplay({
      _id: 'course-456',
      title: 'Legacy Backend',
      status: 'archived',
      unavailableReason: 'archived',
      isAvailable: false,
      isDemo: false,
    });
    assert.equal(archived.isLinkable, false);
    assert.match(archived.label, /Legacy Backend.*Unavailable: archived/);

    const demo = getForumCourseDisplay({
      _id: '660000000000000000000201',
      title: 'Full-Stack MERN Development (Demo Course)',
      code: 'CS-301',
      isDemo: true,
      isAvailable: false,
    });
    assert.equal(demo.isLinkable, false);
    assert.match(demo.label, /CS-301.*Legacy Demo/);
  });

  it('preserves historical courseId during unrelated edits while sending courseId only when reassigned', () => {
    const unchanged = buildThreadEditPayload({
      title: 'Updated title',
      body: 'Updated details',
      skillTags: ['s1'],
      category: 'course',
      currentCourseId: '660000000000000000000201',
      nextCourseId: '',
    });
    assert.equal(unchanged.courseId, undefined);

    const changed = buildThreadEditPayload({
      title: 'Updated title',
      body: 'Updated details',
      skillTags: ['s1'],
      category: 'course',
      currentCourseId: '660000000000000000000201',
      nextCourseId: 'live-course-id',
    });
    assert.equal(changed.courseId, 'live-course-id');
  });
});
