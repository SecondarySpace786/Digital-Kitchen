PHASE 09.7 — ADVANCED SEO, GOOGLE SEARCH VISIBILITY
AND AUTOMATIC RESTAURANT SEO ENGINE

Act as a Senior Technical SEO Engineer, Next.js
Developer and SaaS Platform Architect.

Implement a complete SEO system in my existing
TableOS / Digital Restaurant application.

My objective is to improve organic search visibility
for both the TableOS software and individual restaurants
using the platform.

First inspect the existing codebase, public pages,
metadata configuration, routing architecture,
restaurant database and deployment configuration.

Reuse existing functionality wherever possible.

==================================================
01. PRESERVE EXISTING DESIGN AND ARCHITECTURE
==================================================

- Follow my existing TableOS design system.
- Preserve colors, typography, spacing and layouts.
- Reuse existing UI components.
- Maintain dark and light mode compatibility.
- Maintain mobile responsiveness.
- Preserve existing URLs and QR codes.
- Preserve authentication and permissions.
- Preserve existing business functionality.
- Avoid duplicate pages and duplicate SEO systems.
- Maintain Next.js App Router compatibility.
- Use current official SEO documentation.

==================================================
02. COMPLETE TECHNICAL SEO AUDIT
==================================================

Audit all existing public pages for:

- Missing page titles
- Duplicate metadata
- Missing meta descriptions
- Incorrect heading hierarchy
- Missing image alt text
- Broken internal links
- Incorrect canonical URLs
- Duplicate content
- Mobile usability issues
- Unnecessary JavaScript
- Rendering issues
- Crawlability
- Indexability
- Redirect problems
- Missing structured data
- Slow-loading content
- Incorrect HTTP status codes

Fix identified issues directly.

==================================================
03. DYNAMIC PAGE METADATA
==================================================

Implement centralized and reusable SEO utilities.

Use Next.js Metadata API and generateMetadata
where appropriate.

Support dynamic:

- Page titles
- Meta descriptions
- Canonical URLs
- Open Graph metadata
- Social sharing images
- Twitter/X cards
- Website icons
- Restaurant branding
- Language metadata
- Robots directives
- Breadcrumbs

Generate metadata using actual database information.

Ensure each indexable public page has meaningful,
unique and relevant metadata.

Use an environment-based production website URL.

Avoid localhost and preview deployment URLs in
production metadata.

Support future custom domain migration.

==================================================
04. TABLEOS SOFTWARE SEO
==================================================

Optimize the existing public software website for
relevant search topics such as:

- Restaurant Management Software Pakistan
- Restaurant POS Software Pakistan
- QR Code Restaurant Ordering System
- Restaurant Billing Software
- Smart Restaurant Management System
- Restaurant Inventory Management
- Kitchen Display System
- Restaurant Table Management
- Restaurant Accounting Software
- Restaurant Delivery Management
- Restaurant Loyalty Software
- Digital Menu Software

Organize content naturally around customer needs.

Prepare SEO-friendly feature pages where sufficient
unique and useful content exists.

Suggested routes:

/features
/features/restaurant-pos
/features/qr-ordering
/features/kitchen-display
/features/inventory-management
/features/restaurant-accounting
/features/table-management
/features/online-ordering
/features/delivery-management
/features/customer-loyalty
/features/staff-management
/features/business-intelligence

Each relevant feature page should include:

- Clear headline
- Real feature descriptions
- Practical benefits
- Relevant software screenshots where available
- How the feature works
- Frequently asked questions
- Related internal links
- Request demo or get started action

Use real implemented functionality only.

Do not invent testimonials, customer numbers,
business statistics, awards or performance claims.

Keep the complete public website redesign for
Phase 15.

==================================================
05. AUTOMATIC RESTAURANT SEO ENGINE
==================================================

Implement an automatic SEO system for every
restaurant that chooses to publish its public profile.

Generate SEO metadata using:

- Restaurant name
- Restaurant description
- Cuisine types
- City
- Area
- Business address
- Public contact number
- Opening hours
- Restaurant logo
- Cover image
- Menu categories
- Available dishes
- Prices
- Public reviews
- Delivery availability
- Reservation availability

Example page title:

Royal Cafe Gujrat | Menu, Prices and Online Ordering

Example description:

Explore Royal Cafe in Gujrat, discover its latest
menu, check prices, book a table and order online.

Generate descriptions from actual restaurant data.

Support meaningful public pages for:

- Restaurant profile
- Digital menu
- Public dishes
- Online ordering
- Reservations
- Public reviews
- Contact and location

Reuse existing public restaurant URLs.

Create new public routes only when required.

Ensure public menu pages use stable, token-free URLs.

Keep table-specific QR ordering links private and
excluded from search indexing.

==================================================
06. RESTAURANT SEO SETTINGS
==================================================

Add an SEO and Search Visibility section inside
the existing restaurant Settings page.

Avoid unnecessary additional sidebar links.

Allow authorized owners to manage:

- Enable public restaurant profile
- Allow search engine indexing
- Automatic SEO generation
- Custom SEO title
- Custom meta description
- Public restaurant description
- Cuisine categories
- City and location
- Public business contact information
- Google Maps URL
- Social media links
- Social sharing image
- Restaurant slug

Show a live Google-style search preview.

Show social sharing previews.

Provide practical recommendations for missing
restaurant information.

Include character counters and validation.

Preserve old public URLs through appropriate redirects
when a restaurant slug changes.

Protect all settings with server-side authorization.

==================================================
07. AUTOMATIC XML SITEMAP
==================================================

Implement dynamic XML sitemap generation using the
appropriate Next.js conventions.

Include eligible:

- Homepage
- Feature pages
- Public restaurant profiles
- Public menus
- Public booking pages
- Public delivery pages
- Other useful public content

Automatically reflect published and unpublished
restaurants.

Support sitemap splitting when scale requires it.

Use accurate last-modified dates.

Exclude private, duplicate, unavailable, unapproved
and demo content.

==================================================
08. ROBOTS.TXT AND PRIVACY
==================================================

Implement an appropriate robots.txt configuration
and page-level indexing controls.

Keep the following excluded from search indexing:

- Owner dashboards
- Staff dashboards
- POS
- Kitchen screens
- Login and authentication pages
- Password reset pages
- Customer accounts
- Payments
- Receipts
- Financial reports
- Customer records
- Order tracking tokens
- Private table QR URLs
- Rider tracking links
- Admin panels
- Internal APIs
- Demo workspaces
- Preview deployments

Protect private routes using authentication and
server-side authorization independently of SEO settings.

Never include private identifiers, tokens, customer
details or sensitive URLs in public metadata.

==================================================
09. STRUCTURED DATA
==================================================

Implement valid JSON-LD structured data where
appropriate.

Evaluate:

- Organization
- SoftwareApplication
- WebSite
- Restaurant
- LocalBusiness
- BreadcrumbList
- Menu
- MenuSection
- MenuItem
- OpeningHoursSpecification
- PostalAddress
- GeoCoordinates
- Offer
- FAQPage
- AggregateRating where eligible

Follow current Google Search and Schema.org guidance.

Structured data must match visible page content.

Never generate fake reviews, ratings, prices,
locations or availability.

Validate structured data and report eligibility
limitations honestly.

==================================================
10. AUTOMATIC SOCIAL SHARING PREVIEWS
==================================================

When someone shares eligible links on WhatsApp,
Facebook, LinkedIn or other platforms, generate
professional previews using:

- Restaurant logo
- Restaurant name
- Dish image where relevant
- Dish name
- Actual price
- Restaurant branding
- Page title
- Description

Use existing restaurant images and branding.

Provide fallback sharing images.

Automatically refresh previews when relevant
restaurant information changes, subject to
external platform caching.

==================================================
11. LOCAL SEO AND MULTILINGUAL SUPPORT
==================================================

Support restaurant discovery through accurate
location-based information.

Include:

- City
- Area
- Address
- Cuisine
- Business opening hours
- Public location information
- Google Maps links

Support English, Urdu and Roman Urdu where genuine
localized content is available.

Use appropriate language tags and hreflang for
valid translated page variants.

Avoid generating thin or duplicate location pages.

==================================================
12. PERFORMANCE AND CORE WEB VITALS
==================================================

Optimize public pages for:

- Fast initial loading
- Image optimization
- Responsive images
- Server rendering
- Font optimization
- Minimal layout shifts
- Efficient caching
- Reduced JavaScript
- Mobile responsiveness

Preserve existing Vercel Speed Insights and Web
Analytics privacy protections.

Target good Core Web Vitals under realistic conditions.

Measure actual results and report test environments.

==================================================
13. SEO HEALTH AND MONITORING
==================================================

Add an owner-accessible SEO Health section showing:

- Public visibility status
- Metadata completeness
- Missing descriptions
- Missing images
- Missing opening hours
- Missing location information
- Broken public links
- Sitemap eligibility
- Structured data validation status
- Mobile usability recommendations
- SEO improvement suggestions

If displaying an internal SEO score, explain how
it is calculated.

Never present an internal checklist score as an
official Google ranking score.

Include support for Google Search Console verification
through the appropriate environment configuration.

Document manual Google Search Console and sitemap
submission steps.

==================================================
14. DATABASE AND DEPLOYMENT SAFETY
==================================================

The project previously experienced missing database
tables across multiple development phases.

Inspect the current schema and migration workflow.

Reuse existing database health and migration tools.

If new database fields or tables are necessary:

- Prepare non-destructive migrations.
- Include rollback instructions.
- Preserve existing records and relationships.
- Update backup and restore coverage.
- Update demo data where relevant.
- Test migrations in an isolated environment.
- Verify schema synchronization.

Do not automatically modify the production database,
purchase services or deploy to production.

==================================================
15. TESTING AND FINAL REPORT
==================================================

Perform:

- Production build
- TypeScript checks
- ESLint
- SEO metadata tests
- Sitemap validation
- Robots validation
- Structured data validation
- Mobile responsiveness checks
- Public URL testing
- Private URL exclusion testing
- Cross-restaurant isolation testing
- Broken link checks
- Performance testing

Verify that private data is never exposed through
metadata, structured data or sitemaps.

Provide:

- Features implemented
- Files changed
- Database changes
- SEO issues fixed
- New public URLs
- Excluded private URLs
- Actual performance results
- Google Search Console setup instructions
- Remaining manual configuration
- Recommended Git commit message

Complete the actual implementation and testing.

Do not promise guaranteed Google rankings.

Do not start Phase 10 during this implementation.