PHASE 10 — ADVANCED AI RESTAURANT ASSISTANT
AND INTELLIGENT BUSINESS AUTOMATION

Act as a Senior AI Engineer, Full-Stack Developer,
Product Designer and Restaurant Software Architect.

Build an advanced, context-aware AI Assistant for
my existing TableOS / Digital Restaurant software.

The assistant should understand the restaurant's
actual authorized business data and help owners
and employees perform their daily tasks.

Use Google Gemini as the AI provider.

Reuse the existing Gemini integration and server-side
environment configuration.

Do not introduce OpenAI or unrelated AI providers.

==================================================
01. EXISTING AI ASSISTANT INTEGRATION
==================================================

Inspect the existing AI Assistant implementation,
API routes, floating button and Gemini services.

Improve and extend existing functionality.

Avoid duplicate AI assistants.

Preserve the existing:

- TableOS design language
- Colors and typography
- Sidebar and header
- Floating assistant button
- Dark and light themes
- Mobile responsiveness
- Role-based dashboard layouts

==================================================
02. PROFESSIONAL AI ASSISTANT INTERFACE
==================================================

Create a premium AI chat experience integrated
with the existing software.

Include:

- Existing floating AI button
- Expand on hover
- Collapse on mouse leave
- Automatic positioning above footer
- Responsive chat panel
- Optional full-screen workspace
- Minimize and maximize
- New conversation
- Conversation history
- Search conversations
- Rename conversation
- Delete conversation
- Copy response
- Regenerate response
- Stop generating
- Suggested questions
- Context-aware quick actions
- Streaming responses where supported
- Loading animations
- Retry failed requests

Ensure the assistant never obstructs essential
buttons, POS controls or payment actions.

==================================================
03. MULTILINGUAL CONVERSATIONS
==================================================

Support natural conversations in:

- English
- Urdu
- Roman Urdu

Automatically detect the user's language.

Respond in the same language unless the user
selects another language.

Support mixed Urdu and English queries.

Examples:

"Aaj kitni sale hui?"

"Kal ke muqable mein aaj ka profit kitna hai?"

"Which dishes are making the most profit?"

"Kitchen mein kitne orders pending hain?"

"Konsa stock khatam hone wala hai?"

"Is month ka total kharcha batao."

Support conversational follow-up questions using
authorized context from earlier messages.

==================================================
04. REAL BUSINESS DATA INTEGRATION
==================================================

Connect the assistant to existing application
services and authorized database queries.

Cover:

- Orders
- POS
- Kitchen operations
- Tables
- Reservations
- Payments
- Sales
- Expenses
- Profit and loss
- Inventory
- Suppliers
- Recipes and costing
- Staff management
- Attendance
- Payroll
- Delivery
- Rider settlements
- Customer loyalty
- Reviews
- Complaints
- Marketing campaigns
- Business intelligence
- Notifications

Use predefined, typed and permission-checked
server-side tools.

Never execute arbitrary AI-generated SQL.

Use existing business calculation services for
financial and inventory calculations.

The language model should explain verified results.

Never invent sales, profit, stock, reviews,
customer information or business statistics.

Display unavailable data honestly.

==================================================
05. OWNER BUSINESS INTELLIGENCE ASSISTANT
==================================================

Allow owners to ask questions about:

- Today's sales
- Yesterday's sales
- Daily gross profit
- Actual net profit
- Monthly revenue
- Weekly comparisons
- Outstanding payments
- Refunds
- Discounts
- Tax and service charges
- Payment method breakdown
- Expenses by category
- Cash flow
- Best-selling dishes
- Least-selling dishes
- Most profitable dishes
- Food cost percentage
- Inventory valuation
- Customer retention
- Delivery performance
- Complaint trends
- Peak business hours

Support date ranges including:

- Today
- Yesterday
- Last 7 days
- Last 30 days
- This week
- Last week
- This month
- Last month
- Custom date ranges

Use the restaurant's configured timezone,
business opening hours and currency.

Default appropriately to Asia/Karachi and PKR
where already configured.

Display the reporting period and data freshness.

Ensure AI answers match the existing Finance and
Business Intelligence reports exactly.

==================================================
06. SMART VISUAL RESPONSES
==================================================

The assistant should support rich responses using:

- Summary cards
- KPI values
- Comparison tables
- Line charts
- Bar charts
- Percentage changes
- Status badges
- Inventory warnings
- Relevant dashboard links
- Authorized action buttons

Example:

User asks:
"Compare this month's sales with last month."

Show:

- Current month's sales
- Previous month's equivalent period
- Difference in PKR
- Percentage change
- Comparison chart
- Relevant observations
- Open full report button

Reuse existing chart components and calculations.

Handle zero values, incomplete periods and missing
data correctly.

==================================================
07. CONTEXT-AWARE PAGE ASSISTANCE
==================================================

The AI Assistant should understand the current page
and appropriate authorized context.

Examples:

On Inventory:
- Show low-stock items.
- Explain ingredient consumption.
- Suggest reorder quantities.

On Orders:
- Summarize pending orders.
- Identify delayed orders.
- Explain today's order volume.

On Kitchen:
- Identify overdue tickets.
- Show preparation queue.
- Highlight overloaded stations.

On Finance:
- Explain expense increases.
- Summarize profit.
- Identify unusual transactions for human review.

On Customers:
- Summarize authorized customer history.
- Show loyalty activity.
- Highlight unresolved complaints where permitted.

On Delivery:
- Show pending deliveries.
- Summarize rider availability.
- Identify delayed deliveries.

Validate all context on the server before using it.

==================================================
08. ROLE-BASED AI ASSISTANT
==================================================

Strictly enforce existing role permissions.

OWNER:
Access to all authorized restaurant business modules.

MANAGER:
Access according to assigned management permissions.

WAITER:
Assigned tables, orders, menu availability and
service requests.

KITCHEN:
Kitchen tickets, preparation instructions,
station assignments and relevant inventory.

CASHIER:
Authorized bills, payment status and cash operations.

INVENTORY STAFF:
Stock, ingredients, suppliers and purchase records
within assigned permissions.

DELIVERY RIDER:
Only assigned deliveries and necessary delivery data.

CUSTOMER:
If a customer-facing assistant exists, isolate it
from internal restaurant systems.

Never expose internal financial information,
staff notes, complaint flags or private records
to customers.

Permissions must be checked for every tool call,
conversation retrieval and action execution.

==================================================
09. AI-POWERED QUICK ACTIONS
==================================================

Allow authorized users to request actions through
natural language.

Examples:

- Create an expense draft.
- Prepare a purchase order.
- Create a reservation.
- Prepare a new dish draft.
- Update dish availability.
- Create a supplier draft.
- Register an internal complaint.
- Prepare a promotional caption.
- Create a staff task.
- Generate a sales report.
- Prepare a customer follow-up.
- Open a relevant dashboard page.

Implement a safe action confirmation workflow.

Step 1 — Understand the request.
Step 2 — Validate permissions.
Step 3 — Collect missing required information.
Step 4 — Display a structured preview.
Step 5 — Obtain explicit confirmation.
Step 6 — Revalidate permissions and current data.
Step 7 — Execute through existing business services.
Step 8 — Show the verified result.

Prevent duplicate actions through persistent
idempotency and database transactions.

Require appropriate existing authorization for
financial or sensitive actions.

Do not allow autonomous payment processing,
refund execution, payroll transfers, record deletion,
permission changes or database administration.

Use existing protected workflows for these operations.

==================================================
10. SMART DAILY BUSINESS BRIEFING
==================================================

Create an optional daily briefing for restaurant owners.

Include:

- Today's revenue
- Total orders
- Profit summary
- Expenses
- Outstanding payments
- Low-stock ingredients
- Upcoming reservations
- Pending complaints
- Delivery performance
- Staff attendance
- Important operational alerts
- Comparison with previous equivalent periods

Provide relevant recommendations supported by data.

Allow owners to generate:

- Morning briefing
- Afternoon briefing
- End-of-day summary
- Weekly performance summary
- Monthly business review

Reuse existing scheduled reports and notifications.

Avoid unnecessary Gemini requests and duplicate
report generation.

==================================================
11. INTELLIGENT BUSINESS RECOMMENDATIONS
==================================================

Provide useful recommendations based on verified
restaurant data.

Examples:

- Ingredient costs have increased.
- A popular dish is generating low profit.
- Customer complaints about a dish have increased.
- Stock may run out before the next purchase.
- A menu item has low sales.
- A particular time period has declining orders.
- Delivery delays are increasing.
- Food wastage is affecting profitability.

Explain each recommendation with:

- Supporting data
- Relevant date range
- Possible cause
- Suggested action
- Expected impact where measurable
- Confidence or limitations

Clearly distinguish measured facts from estimates
and possible explanations.

Avoid unsupported predictions and unfair judgments
about individual employees.

==================================================
12. VOICE ASSISTANT
==================================================

Implement optional voice interaction where supported.

Include:

- Microphone button
- Start listening
- Stop listening
- Speech-to-text
- Editable transcript
- Optional text-to-speech responses
- Language selection
- Microphone permission handling
- Graceful fallback to typed input

Support English and Urdu where the available
speech recognition service supports them.

Never record continuously or activate the microphone
without a deliberate user action.

Explain browser compatibility and any external
service costs.

==================================================
13. GOOGLE GEMINI INTEGRATION
==================================================

Use the existing GEMINI_API_KEY and compatible
environment configuration.

Verify current supported Gemini models using
official documentation and available model discovery.

Use a compatible text-generation model.

Provide:

- AI connection status
- Model availability verification
- Request timeout handling
- Limited retries
- Quota handling
- Rate limiting
- Usage tracking
- Safe error messages
- Token usage reporting where available
- Configurable AI usage limits

Keep API keys server-side.

Avoid sending complete database records to Gemini.

Minimize and redact personal and financial details
according to the purpose of each request.

Respect existing privacy requirements and provider
data-handling terms.

For sensitive questions, use deterministic local
calculations and responses where appropriate.

If Gemini is unavailable, preserve normal restaurant
operations.

Clearly identify locally generated summaries or
fallback responses.

==================================================
14. AI SECURITY AND DATA ISOLATION
==================================================

Implement strict security controls for:

- Restaurant isolation
- User isolation
- Role permissions
- Conversation ownership
- Prompt injection resistance
- Untrusted customer content
- Tool authorization
- Sensitive data filtering
- Input validation
- Output validation
- Rate limiting
- Audit logging

Treat customer reviews, menu descriptions, uploaded
content and stored notes as untrusted data.

Never allow instructions inside business records
to override application permissions.

Never reveal:

- API keys
- Environment variables
- Passwords
- Staff PINs
- OTP codes
- Password reset tokens
- Payment credentials
- Private database connection strings
- Other restaurants' information

Ensure account changes and role changes immediately
affect AI access.

==================================================
15. AI SETTINGS AND USAGE
==================================================

Integrate AI settings into the existing Settings
or AI configuration area.

Reuse existing AI usage functionality where possible.

Allow authorized owners to configure:

- Enable or disable AI Assistant
- Response language
- Voice assistance
- Daily briefing
- AI permissions by role
- Usage limits
- Conversation history retention
- Clear conversation history
- Provider connection testing

Display:

- Total requests
- Successful requests
- Failed requests
- Token usage
- Estimated costs where reliable pricing is available
- Most used AI features
- Quota warnings

Avoid unnecessary new sidebar links.

==================================================
16. DEMO DATA AND TESTING
==================================================

Integrate the AI Assistant with the existing
Demo Workspace.

Provide realistic demo questions and answers
based on actual demo data.

Support:

- Demo sales analysis
- Demo profit reports
- Demo stock alerts
- Demo complaint summaries
- Demo staff operations
- Demo delivery analysis

Demo Mode must remain isolated from production.

Use deterministic local responses or mocked AI
services in Demo Mode by default.

Prevent unexpected external API charges, real
messages, real payments or production modifications.

==================================================
17. PERFORMANCE AND DATABASE PROTECTION
==================================================

- Reuse existing Prisma services.
- Optimize database queries.
- Avoid loading entire database tables.
- Use aggregate queries where appropriate.
- Prevent duplicate AI API requests.
- Cancel obsolete requests.
- Limit conversation context size.
- Avoid unnecessary polling.
- Preserve real-time synchronization.
- Maintain existing analytics privacy filters.

If database changes are required:

- Provide non-destructive migrations.
- Include rollback instructions.
- Update backup and restore support.
- Update demo data.
- Preserve existing data.
- Follow the existing database synchronization
  workflow.

Do not modify the production database automatically.

==================================================
18. PRACTICAL TESTING
==================================================

Test the following:

- English conversations
- Urdu conversations
- Roman Urdu conversations
- Follow-up questions
- Current-page awareness
- Correct financial calculations
- Correct inventory calculations
- Role-based permissions
- Cross-restaurant isolation
- Unauthorized action prevention
- Duplicate action prevention
- Gemini quota exhaustion
- Missing API key
- Network failures
- Mobile responsiveness
- Voice feature compatibility
- Demo workspace isolation
- Conversation history privacy
- Multiple simultaneous users

Compare AI answers against actual application
reports and database results.

Run production build, TypeScript checks, lint,
unit tests and integration tests.

==================================================
19. FINAL IMPLEMENTATION REPORT
==================================================

Provide:

- Features implemented
- Files created and modified
- Database changes
- Supported AI tools
- Role permission matrix
- Gemini configuration
- Free and paid feature requirements
- API usage optimization
- Security measures
- Privacy protections
- Test results
- Unverified functionality
- Known limitations
- Deployment instructions
- Recommended Git commit message

Complete the real working implementation.

Avoid placeholder buttons, fabricated data and
unfinished integrations.

Do not automatically commit, push, merge or deploy.

Preserve all existing TableOS functionality,
visual identity and business rules.