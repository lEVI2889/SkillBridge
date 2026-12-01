const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const Skill = require('../models/Skill');
const { normalizeSkillSlug } = require('../models/Skill');
const { connectDB, disconnectDB } = require('../config/db');

const STARTING_SKILLS = [
  { name: 'JavaScript', category: 'Frontend', aliases: ['JS', 'ECMAScript'], description: 'Core web programming language for frontend and Node.js.' },
  { name: 'TypeScript', category: 'Frontend', aliases: ['TS'], description: 'Typed superset of JavaScript for scalable applications.' },
  { name: 'React', category: 'Frontend', aliases: ['React.js', 'ReactJS'], description: 'Component-based UI library for building web interfaces.' },
  { name: 'Next.js', category: 'Frontend', aliases: ['NextJS'], description: 'Full-stack React framework with SSR and routing.' },
  { name: 'Tailwind CSS', category: 'Frontend', aliases: ['Tailwind', 'TailwindCSS'], description: 'Utility-first CSS framework for rapid UI development.' },
  { name: 'HTML & CSS', category: 'Frontend', aliases: ['HTML5', 'CSS3'], description: 'Foundational web markup and styling.' },
  { name: 'Node.js', category: 'Backend', aliases: ['Node', 'NodeJS'], description: 'JavaScript runtime for server-side applications.' },
  { name: 'Express.js', category: 'Backend', aliases: ['Express'], description: 'Minimalist web framework for Node.js APIs.' },
  { name: 'Python', category: 'Backend', aliases: ['Py'], description: 'General-purpose language used in backend, scripting, and AI.' },
  { name: 'Django', category: 'Backend', aliases: ['Django REST'], description: 'High-level Python web framework.' },
  { name: 'Java', category: 'Backend', aliases: ['JDK'], description: 'Object-oriented language for enterprise backend systems.' },
  { name: 'Spring Boot', category: 'Backend', aliases: ['Spring'], description: 'Java framework for production microservices and APIs.' },
  { name: 'REST APIs', category: 'Backend', aliases: ['REST', 'RESTful API'], description: 'Designing and consuming HTTP REST services.' },
  { name: 'MongoDB', category: 'Database', aliases: ['Mongo'], description: 'Document-oriented NoSQL database.' },
  { name: 'Mongoose', category: 'Database', aliases: ['Mongoose ODM'], description: 'MongoDB object modeling for Node.js.' },
  { name: 'PostgreSQL', category: 'Database', aliases: ['Postgres'], description: 'Relational SQL database system.' },
  { name: 'SQL', category: 'Database', aliases: ['MySQL', 'Relational SQL'], description: 'Structured Query Language for relational databases.' },
  { name: 'Git', category: 'Tools', aliases: ['GitHub', 'Version Control'], description: 'Distributed version control and collaboration.' },
  { name: 'Docker', category: 'DevOps', aliases: ['Containers'], description: 'Containerization for consistent dev and production environments.' },
  { name: 'AWS', category: 'DevOps', aliases: ['Amazon Web Services'], description: 'Cloud infrastructure and deployment services.' },
  { name: 'Machine Learning', category: 'Data & AI', aliases: ['ML'], description: 'Statistical modeling and predictive algorithms.' },
  { name: 'Data Analysis', category: 'Data & AI', aliases: ['Pandas', 'Analytics'], description: 'Cleaning, exploring, and interpreting datasets.' },
  { name: 'UI/UX Design', category: 'Design', aliases: ['Figma', 'Product Design'], description: 'User interface and user experience design.' },
  { name: 'Communication', category: 'Soft Skills', aliases: ['Technical Writing'], description: 'Clear written and verbal collaboration in teams.' },
];

/**
 * Idempotently seed the shared skills catalog.
 * Uses $setOnInsert keyed by normalizedName/slug so existing skills are never
 * duplicated, overwritten, or removed on subsequent runs.
 */
async function seedSkills() {
  await Skill.init();

  let insertedCount = 0;
  let existingCount = 0;

  for (const item of STARTING_SKILLS) {
    const normalizedName = item.name.trim().toLowerCase();
    const slug = normalizeSkillSlug(item.name);

    const result = await Skill.updateOne(
      { $or: [{ normalizedName }, { slug }] },
      {
        $setOnInsert: {
          name: item.name.trim(),
          slug,
          normalizedName,
          category: item.category,
          aliases: item.aliases || [],
          description: item.description || '',
        },
      },
      { upsert: true }
    );

    if (result.upsertedCount > 0) {
      insertedCount += 1;
    } else {
      existingCount += 1;
    }
  }

  const totalCount = await Skill.countDocuments();
  return {
    catalogSize: STARTING_SKILLS.length,
    insertedCount,
    existingCount,
    totalCount,
  };
}

if (require.main === module) {
  (async () => {
    try {
      await connectDB();
      const summary = await seedSkills();
      console.log(
        `Skills seed complete: inserted=${summary.insertedCount}, alreadyPresent=${summary.existingCount}, totalInDB=${summary.totalCount}`
      );
    } catch (err) {
      console.error('Failed to seed skills:', err);
      process.exitCode = 1;
    } finally {
      await disconnectDB();
    }
  })();
}

module.exports = { seedSkills, STARTING_SKILLS };
