const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

const books = [
  ['designing-data-intensive-applications', 'Designing Data-Intensive Applications', 'Martin Kleppmann', 'Distributed systems', 'Trade-offs behind reliable, scalable data systems.', 3],
  ['designing-distributed-systems', 'Designing Distributed Systems', 'Brendan Burns', 'Distributed systems', 'Patterns for building and operating distributed applications.', 2],
  ['database-internals', 'Database Internals', 'Alex Petrov', 'Databases', 'Storage engines, indexes, and distributed database fundamentals.', 2],
  ['postgresql-up-and-running', 'PostgreSQL: Up and Running', 'Regina Obe and Leo Hsu', 'Databases', 'A practical tour of PostgreSQL capabilities and administration.', 4],
  ['software-architecture-the-hard-parts', 'Software Architecture: The Hard Parts', 'Neal Ford et al.', 'Architecture', 'Architecture trade-offs, decomposition, and distributed data.', 2],
  ['release-it', 'Release It!', 'Michael T. Nygard', 'Reliability', 'Production resilience patterns and failure modes.', 3],
  ['accelerate', 'Accelerate', 'Nicole Forsgren, Jez Humble, and Gene Kim', 'Delivery', 'Research on high-performing software delivery teams.', 1],
  ['refactoring', 'Refactoring', 'Martin Fowler', 'Engineering', 'Techniques for improving the design of existing code.', 3],
  ['effective-typescript', 'Effective TypeScript', 'Dan Vanderkam', 'Engineering', 'Practical guidance for using the TypeScript type system.', 4],
];

async function seed() {
  for (const [slug, title, author, category, summary, copies] of books) {
    await prisma.book.upsert({
      where: { slug },
      create: { slug, title, author, category, summary, totalCopies: copies, availableCopies: copies },
      update: { title, author, category, summary },
    });
  }
}

seed().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
