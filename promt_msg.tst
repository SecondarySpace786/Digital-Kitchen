I have already developed a software project called **Digital Restaurant** using Next.js. Now I want to transform it into a complete, professional, full-stack restaurant management system by implementing a proper backend and database.

I want you to act as a **Senior Full-Stack Developer, Software Architect, and Database Engineer**. I expect you to understand the entire project before making any changes.

### Phase 1: Complete Project Analysis
First, thoroughly analyze my existing project:
- Understand the complete folder structure and architecture.
- Review all existing pages, components, features, and functionalities.
- Identify which features are currently frontend-only.
- Understand the existing UI, design system, and user workflows.
- Identify missing features and areas that need improvement.
- Check the current Next.js version and existing dependencies.

**Important:** Do not modify or remove anything during the initial analysis.

### Phase 2: Backend & Database Architecture
I want a proper, scalable backend integrated with my existing Next.js application.

Recommended technologies:
- Next.js API Routes / Route Handlers
- MongoDB Atlas
- Mongoose
- Secure Authentication and Authorization
- JWT or a suitable secure session-based authentication solution
- Cloudinary for image uploads (if needed)

Design a proper database architecture with appropriate schemas, relationships, validation, and indexes.

Consider the following collections:
- Users
- Restaurants
- Categories
- Menu Items / Products
- Orders
- Order Items
- Tables
- Reservations
- Payments
- Reviews

Adjust the database structure according to the actual requirements of my existing project.

### Phase 3: Backend Functionalities
Implement complete backend functionality for:

1. User registration and login.
2. Admin and staff authentication.
3. Role-based access control.
4. Restaurant information management.
5. Food category management.
6. Menu and product CRUD operations.
7. Food image uploads.
8. Shopping cart and order placement (if applicable).
9. Order management and status tracking.
10. Table management and reservations (if applicable).
11. Payment management.
12. Customer management.
13. Reviews and feedback.
14. Admin dashboard with real-time database-driven statistics.
15. Search, filtering, sorting, and pagination.

Only implement features relevant to the actual software. Identify additional requirements during project analysis.

### Phase 4: Security & Best Practices
Make sure to implement:
- Password hashing.
- Secure authentication.
- API protection.
- Input validation.
- Proper error handling.
- Environment variables.
- Protection against unauthorized access.
- Database connection optimization.
- Secure image upload handling.
- Appropriate logging.

Never expose database credentials, API keys, JWT secrets, or other sensitive information in frontend code.

### Phase 5: Frontend & Backend Integration
Connect all existing frontend components with the backend.

Make sure:
- All forms save actual data into MongoDB.
- All dashboard statistics come from real database records.
- CRUD operations work properly.
- Data persists after page refresh.
- Loading states and error messages are handled.
- Existing UI and responsive layouts remain intact.

**Very Important:** Do not unnecessarily redesign my existing frontend. Preserve the current design, styling, components, layouts, and user experience unless a change is technically necessary or I approve it.

### Phase 6: Testing & Deployment Preparation
After implementation:
- Test all APIs.
- Test authentication and authorization.
- Test database operations.
- Test complete user workflows.
- Fix errors and bugs.
- Check responsiveness.
- Prepare the application for production deployment.

### How I Want You to Work

Please follow these rules:

1. First analyze the entire project.
2. Then explain the existing architecture and its limitations.
3. Propose a complete backend and database architecture.
4. Show me the recommended folder structure.
5. Explain the database collections and their relationships.
6. Provide a step-by-step implementation roadmap.
7. Identify any required environment variables and external services.
8. Only start making code changes after completing the analysis and presenting the plan.
9. Work carefully without breaking existing functionality.
10. Do not create duplicate components, APIs, or unnecessary files.
11. Follow clean code principles and maintainable architecture.
12. Do not assume features exist without verifying them in the codebase.

I want this to become a **professional, secure, scalable, and production-ready Digital Restaurant Management System**, not just a frontend demo connected to a database.

Start by analyzing my existing project thoroughly and give me your complete technical assessment and implementation plan.