import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatBdtPrice,
  isValidHttpUrl,
  validateCourseForm,
} from '../src/utils/courseValidation.js';

function setupStorage(tokenValue = 'course-test-jwt') {
  const store = new Map([['skillbridge_dev_token', tokenValue]]);
  globalThis.localStorage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  return store;
}

describe('Course Validation & Pricing Helpers', () => {
  it('formats free and paid BDT prices accurately', () => {
    assert.equal(formatBdtPrice(0, true), 'Free');
    assert.equal(formatBdtPrice(1500, false), 'BDT 1,500');
  });

  it('rejects javascript: and data: URLs while accepting http(s) URLs', () => {
    assert.equal(isValidHttpUrl('https://cdn.example.com/intro.mp4'), true);
    assert.equal(isValidHttpUrl('http://localhost:5000/file.png'), true);
    assert.equal(isValidHttpUrl('javascript:alert(1)'), false);
    assert.equal(isValidHttpUrl('data:text/html,<script>'), false);
  });

  it('allows incomplete sections in draft while rejecting unsafe protocols and enforcing complete lessons on submission', () => {
    const draftCourse = {
      title: 'React Architecture',
      description: 'Learn scalable component patterns and state management.',
      level: 'intermediate',
      skills: ['skill-1'],
      thumbnailUrl: '',
      price: 0,
      isFree: true,
      sections: [{ title: '', order: 0, lessons: [{ title: 'WIP', type: 'video', videoUrl: '' }] }],
    };
    assert.deepEqual(validateCourseForm(draftCourse, false), []);

    const unsafeDraft = {
      ...draftCourse,
      sections: [
        {
          title: 'Sec 1',
          order: 0,
          lessons: [{ title: 'Bad', type: 'video', videoUrl: 'javascript:alert(1)' }],
        },
      ],
    };
    assert.ok(validateCourseForm(unsafeDraft, false).length > 0);
    assert.ok(validateCourseForm(draftCourse, true).length > 0);
  });
});

describe('Course Frontend API Client Contracts', () => {
  it('uses skillbridge_dev_token Bearer auth, server thumbnail endpoint, and propagates 403/401 errors cleanly', async () => {
    const store = setupStorage('jwt-instructor-123');
    const calls = [];
    const origFetch = globalThis.fetch;

    globalThis.fetch = async (url, options = {}) => {
      calls.push({ url, options });
      if (String(url).includes('/api/admin/courses/pending')) {
        return new Response(
          JSON.stringify({ message: 'Forbidden: requires role admin.' }),
          { status: 403, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          name: 'lesson-notes.pdf',
          url: 'https://res.cloudinary.com/demo/thumb.png',
          courses: [],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const { api } = await import('../src/api/client.js');
    try {
      const form = new FormData();
      form.append('thumbnail', new Blob(['png-bytes'], { type: 'image/png' }), 'thumb.png');
      const uploaded = await api.uploadCourseThumbnail(form);
      assert.equal(uploaded.url, 'https://res.cloudinary.com/demo/thumb.png');

      assert.equal(calls[0].url, '/api/uploads/thumbnail');
      assert.equal(calls[0].options.headers.Authorization, 'Bearer jwt-instructor-123');
      assert.equal(calls[0].options.headers['Content-Type'], undefined);

      const attachmentForm = new FormData();
      attachmentForm.append(
        'attachment',
        new Blob(['lesson notes'], { type: 'application/pdf' }),
        'lesson-notes.pdf'
      );
      const attachment = await api.uploadLessonAttachment(attachmentForm);
      assert.equal(attachment.name, 'lesson-notes.pdf');
      assert.equal(calls[1].url, '/api/uploads/lesson-attachment');
      assert.equal(calls[1].options.headers.Authorization, 'Bearer jwt-instructor-123');
      assert.equal(calls[1].options.headers['Content-Type'], undefined);
      assert.equal(store.get('skillbridge_token'), undefined);

      await assert.rejects(
        () => api.listPendingCourses(),
        (err) => err.status === 403 && /requires role admin/.test(err.message)
      );
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});
