export const HOMEPAGE_TRACKS = [
  {
    id: 'track-frontend',
    badge: 'Career Track',
    duration: '12 weeks',
    title: 'Junior Frontend Developer',
    description: 'Build accessible React and Tailwind applications with 4 mentored capstone reviews.',
    footerMeta: '48 lessons • Bangla & English',
    character: 'woman',
  },
  {
    id: 'track-sql',
    badge: 'Course',
    duration: '8 weeks',
    title: 'SQL & Business Analytics',
    description: 'Analyze e-commerce and fintech datasets using PostgreSQL, Python, and Power BI.',
    footerMeta: '32 lessons • Certificate',
    character: 'bomber',
  },
  {
    id: 'track-design',
    badge: 'Career Track',
    duration: '10 weeks',
    title: 'Product Design & Systems',
    description: 'From user research in Dhaka to reusable Figma component kits and developer handoff.',
    footerMeta: '36 lessons • Portfolio',
    character: 'varsity',
  },
];

export const PREVIEW_THREADS = [
  {
    id: 'thread-1',
    topic: 'CV Feedback',
    title: 'How should I format my BUET CSE capstone projects for Dhaka fintech internships?',
    body: 'Should I list my bKash Webhook Tester under Work Experience or Projects when applying to Pathao Pay and SSLCommerz?',
    authorMeta: 'Nusrat Jahan • BUET',
    votes: 24,
    hasAcceptedAnswer: true,
    replyCount: 6,
  },
  {
    id: 'thread-2',
    topic: 'Interview Prep',
    title: 'What do Dhaka React take-home assignments focus on for junior roles?',
    body: 'Most junior React assessments in Dhaka test paginated tables, optimistic filter state, and clean REST error handling.',
    authorMeta: 'Tanvir Ahmed • Dhaka',
    votes: 19,
    hasAcceptedAnswer: false,
    replyCount: 4,
  },
  {
    id: 'thread-3',
    topic: 'Career Switch',
    title: 'Moving from QA manual testing to Data Analytics — best SkillBridge track?',
    body: 'I have 2 years of manual QA experience and want to transition into SQL + Python product analytics. Which SkillBridge track should I start with?',
    authorMeta: 'Farhana Kabir • Sylhet',
    votes: 15,
    hasAcceptedAnswer: false,
    replyCount: 8,
  },
];

export const PENDING_MODULES = {
  cv: {
    moduleLabel: 'Module 1 · Member-1 (Naim)',
    title: 'CV Management',
    branch: 'feature/m1-cv-manager',
    summary:
      'PDF/DOCX CV upload, text extraction, version management, active CV selection, and skill tagging will be wired here in the next integration checkpoint.',
  },
  courses: {
    moduleLabel: 'Module 1 · Member-3 (Mohsina)',
    title: 'Course & Career Track Builder',
    branch: 'feature/m1-m3-course-creation',
    summary:
      'Instructor course authoring, sections/lessons, career track bundling, and admin approval workflows are scheduled for a later integration checkpoint.',
  },
  forum: {
    moduleLabel: 'Module 1 · Member-4 (Raiyan)',
    title: 'Discussion Forum & Threads',
    branch: 'Module1-Feature4-Community_Discussions',
    summary:
      'Skill-tagged discussion threads, replies, upvotes, and accepted answers will be connected here after the Job Posts integration checkpoint.',
  },
};
