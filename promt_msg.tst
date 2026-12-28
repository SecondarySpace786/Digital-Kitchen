PHASE 04.5 — AI MARKETING STUDIO & AUTOMATIC
SOCIAL MEDIA POST GENERATOR

Project: Digital Restaurant / TableOS

Act as a senior full-stack developer, AI integration
engineer, graphic design specialist, database architect
and professional UI/UX designer.

Implement a complete AI-powered Marketing Studio inside
my existing Digital Restaurant / TableOS application.

The objective is to allow restaurant owners to generate
professional food advertisements, promotional posters,
social media posts and marketing captions directly from
their existing menu items and combo deals using OpenAI
and Google Gemini image generation APIs.

The owner should be able to select a dish, click
"Generate AI Post" and receive professional advertisement
designs with minimal manual effort.

Implement the actual frontend, backend, database,
AI integrations, image processing, editing functionality,
storage and testing.

Do not create a frontend-only mockup.

==================================================
01. EXISTING APPLICATION REVIEW
==================================================

Before starting implementation, inspect the existing
project architecture and previous development phases.

Review:

- Restaurant profiles
- Restaurant branding
- Existing logos
- Menu categories
- Menu items
- Product images
- Variants and add-ons
- Combo deals
- Prices and discounts
- Restaurant contact information
- Public ordering URLs
- QR code generation
- Inventory management
- Financial management
- Menu profitability
- Customer analytics
- AI Assistant
- Cloudinary storage
- Role-based permissions
- Demo Workspace
- Backup and restore
- Existing animations
- Existing design system

Reuse existing components, database models, APIs and
business services wherever appropriate.

Do not duplicate existing functionality unnecessarily.

==================================================
02. EXISTING DESIGN SYSTEM — MANDATORY
==================================================

My application already has an established design system.

Strictly follow my existing TableOS design and layouts.

Preserve:

- Original logo and branding
- Existing fonts
- Warm background colors
- Orange accent colors
- Existing buttons
- Cards
- Border radius
- Shadows
- Input fields
- Dropdowns
- Modals
- Sidebar
- Header
- Footer
- Light mode
- Dark mode
- Existing animations

The Marketing Studio should look like a natural extension
of my existing restaurant software.

The generated advertisements may have completely different
creative styles based on the owner's preferences.

Do not redesign unrelated application pages.

==================================================
03. MARKETING STUDIO NAVIGATION
==================================================

Add a new grouped sidebar section named "Marketing".

Include:

- Marketing Studio
- My Designs
- Templates
- Campaigns
- Content Calendar
- Brand Kit
- AI Usage
- Marketing Settings

Suggested routes:

/dashboard/marketing
/dashboard/marketing/designs
/dashboard/marketing/templates
/dashboard/marketing/campaigns
/dashboard/marketing/calendar
/dashboard/marketing/brand-kit
/dashboard/marketing/usage
/dashboard/marketing/settings

Use appropriate Lucide icons.

Integrate with:

- Existing sidebar navigation
- Breadcrumbs
- Global search
- Quick actions
- Role permissions
- Existing page transitions

==================================================
04. GENERATE AI POST BUTTON
==================================================

Add a professional "Generate AI Post" button to:

- Menu item cards
- Menu item action menus
- Menu item details
- Combo deal cards
- Combo deal action menus
- Combo deal details
- Eligible promotional offers

Use an appropriate Sparkles or Wand icon.

When the owner clicks Generate AI Post, open the
Marketing Studio with the selected product information
automatically populated.

The owner should not need to manually re-enter existing
product information.

Support:

- Single dish advertisement
- Multiple dish advertisement
- Combo deal advertisement
- Entire menu promotion
- Category advertisement
- Restaurant advertisement
- Special discount advertisement
- Custom advertisement

==================================================
05. AUTOMATIC PRODUCT DATA COLLECTION
==================================================

Automatically retrieve the following information from
the existing restaurant database where available:

PRODUCT INFORMATION

- Product name
- Product image
- Product description
- Category
- Ingredients
- Original price
- Discounted price
- Discount percentage
- Available sizes
- Available variants
- Combo contents
- Preparation time
- Availability

RESTAURANT INFORMATION

- Restaurant name
- Restaurant logo
- Brand colors
- Restaurant address
- Business contact number
- WhatsApp business number
- Opening hours
- Public ordering URL
- Public booking URL
- Public reviews URL
- Ordering QR code
- Restaurant tagline

Allow the owner to select which information should
appear on the advertisement.

Never include internal information such as:

- Ingredient purchase costs
- Profit margins
- Supplier details
- Staff credentials
- Private customer information
- Database credentials
- Internal restaurant URLs
- Authentication tokens

==================================================
06. AI PROVIDER INTEGRATION
==================================================

Implement server-side provider integrations for:

1. OpenAI Image Generation
2. Google Gemini Image Generation

Use officially supported image generation and editing
models available at implementation time.

Verify the latest official API documentation before
implementing each integration.

Provide provider selection:

- OpenAI
- Google Gemini
- Auto Select

Allow separate configuration of:

- Image generation provider
- Caption generation provider
- Image generation model
- Text generation model
- Image quality
- Generation count
- Supported image dimensions

Suggested environment variable names:

OPENAI_API_KEY=
OPENAI_IMAGE_MODEL=
OPENAI_TEXT_MODEL=

GEMINI_API_KEY=
GEMINI_IMAGE_MODEL=
GEMINI_TEXT_MODEL=

Inspect existing environment configuration first.
Reuse existing compatible variables where appropriate.

Never hardcode API keys.

Never expose provider secrets to the browser.

Do not use NEXT_PUBLIC variables for secret API keys.

Implement a provider abstraction layer so additional
providers can be integrated in the future.

Handle:

- Missing API keys
- Invalid API keys
- Insufficient provider balance
- Rate limits
- Unsupported model capabilities
- Generation timeouts
- Provider errors
- Content restrictions
- Network failures

Provide clean, understandable error messages.

Never automatically switch to another paid provider
without the owner's configured permission.

Do not silently generate fake AI results.

==================================================
07. PROFESSIONAL MARKETING STUDIO LAYOUT
==================================================

Create a professional three-section editing workspace.

LEFT PANEL — CREATION CONTROLS

- Product selection
- Restaurant information
- AI provider selection
- Design style
- Advertisement type
- Background preferences
- Color preferences
- Language selection
- Social media platform
- Image dimensions
- Custom prompt
- Generation settings

CENTER PANEL — LIVE CANVAS

- Large advertisement preview
- Zoom in
- Zoom out
- Fit to screen
- Canvas resizing
- Draggable elements
- Editable text
- Product image
- Price badge
- Restaurant logo
- QR code
- Alignment guides
- Safe area indicators

RIGHT PANEL — PROPERTIES AND LAYERS

- Selected element properties
- Typography
- Text color
- Background color
- Position
- Size
- Opacity
- Rotation
- Shadow
- Border
- Layer ordering
- Element visibility
- Lock and unlock controls

TOP TOOLBAR

- Design name
- Undo
- Redo
- Save Draft
- Duplicate
- Preview
- Generate AI
- Download
- Share

Allow collapsing editing panels for additional workspace.

Provide responsive layouts for smaller screens.

==================================================
08. AI DESIGN STYLES
==================================================

Create a visually appealing design style selector with
preview thumbnails.

Include:

- Premium Food Advertisement
- Restaurant Luxury
- Dark Cinematic
- Modern Minimal
- Elegant White
- Orange and Black
- Street Food
- Fast Food Promotion
- Pakistani Traditional
- Vintage Restaurant
- Modern Typography
- Bright and Colorful
- Fresh and Healthy
- Rustic Wooden Background
- Neon Night
- Professional Studio Photography
- Family Restaurant
- Premium BBQ
- Pizza Promotion
- Burger Promotion
- Dessert and Ice Cream
- Coffee Shop
- Special Discount
- Flash Sale
- New Arrival
- Weekend Special
- Festival Special
- Ramadan Special
- Eid Special
- Birthday Deal
- Custom Creative Prompt

Each style should produce meaningfully different
composition, lighting, backgrounds and visual treatments.

Do not simply change background colors while using
the same repetitive layout.

==================================================
09. ORIGINAL FOOD IMAGE PRESERVATION
==================================================

This is extremely important.

Restaurant owners already upload photographs of their
actual dishes.

Provide image generation modes:

MODE 1 — PRESERVE ORIGINAL DISH

Use the actual uploaded dish photograph.

Remove or replace the background where supported.

Preserve the real food appearance, portion size,
ingredients and presentation.

MODE 2 — ENHANCE ORIGINAL IMAGE

Improve:

- Lighting
- Contrast
- Sharpness
- Background
- Composition
- Color balance
- Professional presentation

Avoid materially misrepresenting the original dish.

MODE 3 — AI CREATIVE FOOD IMAGE

Generate a creative advertisement using the product
description and supported reference images.

Clearly identify AI-generated product imagery to the
owner during editing and approval.

MODE 4 — BACKGROUND ONLY

Generate an attractive advertising background and
place the original dish image on top.

MODE 5 — EXISTING IMAGE WITH TEMPLATE

Allow creating complete advertisements using existing
product photographs and built-in templates without
requiring an AI API call.

Never overwrite original menu photographs.

==================================================
10. ACCURATE TEXT, PRICES, LOGOS AND QR CODES
==================================================

Implement a hybrid advertisement generation system.

Use AI primarily for:

- Creative visual composition
- Backgrounds
- Food imagery
- Lighting
- Decorative elements
- Artistic effects
- Headline suggestions
- Marketing captions

Use deterministic application rendering for:

- Restaurant name
- Original restaurant logo
- Exact product name
- Product price
- Discounted price
- Discount percentage
- Phone number
- Address
- Website
- Promotional dates
- Call-to-action buttons
- QR code

Do not depend on AI-generated image text for important
business information.

All important text must remain editable.

Never allow AI to invent product prices, discounts,
ingredients, contact information or promotional claims.

Generate QR codes using the existing QR code service
or an appropriate deterministic QR library.

Verify QR codes can be decoded after final image export.

Use the restaurant's actual public ordering URL.

Never generate production advertisement QR codes
containing localhost addresses.

==================================================
11. SOCIAL MEDIA PLATFORM FORMATS
==================================================

Provide ready-made format presets:

Instagram Square
1080 × 1080

Instagram Portrait
1080 × 1350

Instagram Story
1080 × 1920

Instagram Reel Cover
1080 × 1920

Facebook Post
1200 × 630

Facebook Story
1080 × 1920

WhatsApp Status
1080 × 1920

TikTok Vertical
1080 × 1920

YouTube Thumbnail
1280 × 720

Digital Restaurant Display
1920 × 1080

Website Banner
1920 × 600

A4 Promotional Flyer
Print-ready dimensions

Custom Size
User-defined width and height

Allow generating multiple selected formats from one
design.

Implement responsive design reflow instead of simply
stretching or cropping the same image.

Maintain correct aspect ratios and safe margins.

Keep prices, product names, logos and QR codes visible
across all supported formats.

==================================================
12. MULTIPLE AI DESIGN VARIATIONS
==================================================

Allow the user to choose:

- 1 Design
- 2 Designs
- 3 Designs
- 4 Designs

Generate visually distinct alternatives.

Example:

Design 1 — Premium Dark Background
Design 2 — Minimal White Background
Design 3 — Orange Promotional Layout
Design 4 — Cinematic Food Photography

Display variations in a professional comparison gallery.

Each variation should support:

- Preview
- Select
- Edit
- Save
- Download
- Regenerate
- Generate Similar
- Delete

Display the estimated API cost before generation where
pricing information is available.

Require confirmation before starting paid generation.

==================================================
13. BUILT-IN CANVA-STYLE POST EDITOR
==================================================

Implement an interactive graphical editing canvas.

Use an appropriate maintained canvas editing solution
compatible with the existing Next.js architecture.

Support:

- Drag and drop
- Resize
- Rotate
- Duplicate
- Delete
- Copy and paste
- Multi-selection
- Group elements
- Ungroup elements
- Lock elements
- Hide elements
- Bring forward
- Send backward
- Alignment guides
- Snap to center
- Snap to edges
- Undo
- Redo
- Zoom
- Pan
- Reset position

TEXT EDITING

- Add headline
- Add subtitle
- Add paragraph
- Change font
- Change font size
- Bold
- Italic
- Text alignment
- Text color
- Text outline
- Letter spacing
- Line height
- Text shadow
- Background highlight

IMAGE EDITING

- Upload additional image
- Replace image
- Crop
- Resize
- Rotate
- Flip
- Adjust brightness
- Adjust contrast
- Adjust saturation
- Adjust opacity
- Remove background where supported
- Replace background
- Apply shadow

ELEMENTS

- Shapes
- Lines
- Circles
- Rectangles
- Decorative elements
- Price badges
- Discount stickers
- Restaurant logo
- QR code
- Social media icons
- Call-to-action buttons

Store editable canvas information as structured data.

When a saved design is reopened, all editable elements
must remain functional.

Do not save only a flattened image.

==================================================
14. SMART PRICE AND DISCOUNT BADGES
==================================================

Provide customizable price badge templates.

Examples:

- ONLY PKR 499
- JUST PKR 650
- SPECIAL OFFER
- 20% OFF
- BUY 1 GET 1
- LIMITED TIME OFFER
- WEEKEND SPECIAL
- NEW ARRIVAL
- BEST SELLER
- ORDER NOW

Support:

- Original price with strikethrough
- Discounted price
- Percentage discount
- Fixed discount
- Promotional validity dates
- Configurable badge colors
- Different badge shapes
- Badge positioning

Automatically calculate applicable discount values using
existing business data.

Prevent misleading discount claims.

A marketing draft must never silently change the actual
menu selling price or create a live discount.

==================================================
15. AI CAPTION AND CONTENT GENERATOR
==================================================

Generate professional marketing content alongside
advertisement images.

Support:

- Marketing headline
- Short promotional description
- Long social media caption
- Instagram caption
- Facebook caption
- WhatsApp promotional message
- Call to action
- Relevant hashtags
- Emoji suggestions
- Promotional slogans
- Alternative headlines

Provide language selection:

- English
- Urdu
- Roman Urdu
- English + Urdu
- English + Roman Urdu
- Custom supported language

Provide tone selection:

- Professional
- Friendly
- Luxury
- Funny
- Emotional
- Energetic
- Youthful
- Traditional
- Premium
- Family-friendly

Include:

- Copy caption
- Edit caption
- Regenerate caption
- Shorten
- Expand
- Rewrite
- Translate
- Generate alternatives

Example Roman Urdu caption:

Har bite mein zabardast taste aur perfect crunch!

Enjoy our delicious Zinger Burger for just PKR 650.

Order now from Digital Restaurant.

Ensure generated content uses the correct restaurant
and product information.

==================================================
16. URDU AND ROMAN URDU SUPPORT
==================================================

Provide proper Urdu typography support.

Ensure:

- Correct RTL text rendering
- Urdu letter connection
- Suitable Urdu fonts
- Correct punctuation
- Correct text alignment
- Proper mixed English and Urdu rendering
- Correct currency and numerical positioning
- Exported images preserve Urdu typography

Avoid broken Urdu characters or disconnected letters.

Continue supporting English and Roman Urdu as LTR text.

Use fonts with appropriate commercial usage rights.

==================================================
17. RESTAURANT BRAND KIT
==================================================

Create a dedicated Brand Kit page.

Allow restaurant owners to configure:

- Primary logo
- Secondary logo
- Transparent logo
- Brand colors
- Primary font
- Secondary font
- Urdu font
- Restaurant tagline
- Preferred advertisement style
- Business phone number
- WhatsApp number
- Restaurant address
- Website
- Social media links
- Default ordering QR code
- Default call to action
- Watermark
- Footer information

Automatically apply selected branding to new designs.

Allow owners to save multiple brand presets.

Use the existing restaurant branding as the default.

Marketing-specific changes must not unintentionally
overwrite the main restaurant profile.

==================================================
18. PROFESSIONAL TEMPLATE LIBRARY
==================================================

Create at least 24 genuinely different editable starter
templates covering restaurant marketing needs.

Organize templates into categories:

- Burgers
- Pizza
- BBQ
- Pakistani food
- Fast food
- Chinese food
- Desserts
- Beverages
- Combo deals
- Discount offers
- Breakfast
- Lunch
- Dinner
- Family deals
- Weekend offers
- New arrivals
- Seasonal campaigns
- Ramadan
- Eid
- Restaurant branding

Each template should have:

- Preview thumbnail
- Editable text layers
- Editable product image
- Editable price badge
- Editable logo
- Color customization
- Supported aspect ratios

Allow users to:

- Use template
- Preview template
- Save to favourites
- Duplicate template
- Create custom template
- Save current design as template

The template system must remain usable even when no
AI provider is configured.

==================================================
19. COMBO DEAL POST GENERATOR
==================================================

Provide dedicated layouts for combo advertisements.

Automatically retrieve:

- Combo name
- Included products
- Product quantities
- Individual product images
- Original total value where calculable
- Combo selling price
- Actual savings
- Promotional validity
- Restaurant information

Example:

FAMILY FEAST

2 Zinger Burgers
1 Large Pizza
2 Regular Fries
1.5L Drink

Original Price: PKR 3,000
Deal Price: PKR 2,499
Save: PKR 501

Provide visually balanced layouts for multiple food
products.

Preserve accurate product quantities.

Allow the owner to rearrange individual product images.

==================================================
20. SMART MARKETING RECOMMENDATIONS
==================================================

Integrate with existing sales, inventory and financial
modules.

Analyze authorized business information to recommend
promotional opportunities.

Examples:

- High-profit products
- Low-selling products
- Newly added dishes
- Popular combo deals
- Weekend promotions
- Slow business hours
- Seasonal offers
- Customer favourites
- Excess eligible inventory
- Upcoming special occasions

For each recommendation display:

- Suggested product
- Reason for recommendation
- Relevant sales information
- Current selling price
- Estimated direct cost
- Suggested promotional price
- Estimated gross profit
- Estimated profit margin
- Generate Post button

Never recommend expired, unsafe or unavailable products.

Do not automatically change product prices.

Financial recommendations must only be visible to
authorized employees.

Calculate profitability internally.

Do not send confidential financial or customer data
to external AI providers unnecessarily.

==================================================
21. PROMOTION PROFIT CALCULATOR
==================================================

Before generating a discounted advertisement, provide
a profitability preview.

Example:

Original Selling Price: PKR 650
Direct Cost: PKR 300
Discount: 20%
Promotional Price: PKR 520
Estimated Gross Profit: PKR 220
Estimated Gross Margin: 42.31%

Display:

- Original gross profit
- New estimated gross profit
- Profit difference
- Discount percentage
- Break-even selling price
- Margin warning

Show a warning if the proposed promotion would sell
below recorded direct cost.

Clearly distinguish estimated cost from actual cost.

Do not calculate missing ingredient costs as zero.

Require appropriate permission before creating an actual
live promotion.

==================================================
22. AUTOMATIC POST GENERATION
==================================================

Create configurable automation settings.

Optional triggers:

- New dish created
- New combo deal created
- Product discount activated
- New menu category created
- Weekend campaign
- Daily special
- Weekly marketing suggestions
- Scheduled festival promotion

Allow configuration of:

- Enabled or disabled
- AI provider
- Design style
- Language
- Platform format
- Number of variations
- Approval requirement
- Monthly generation limit
- Maximum spending limit

Automatic generation must be disabled by default.

Require explicit owner opt-in for paid automation.

Automatically generated advertisements must be saved
as drafts.

Never automatically publish advertisements without the
appropriate explicit approval.

Prevent duplicate generation jobs and repeated charges
for the same event.

==================================================
23. MY DESIGNS AND MARKETING GALLERY
==================================================

Create a professional design management gallery.

Display:

- Design thumbnail
- Design title
- Associated dish or combo
- AI provider
- Platform
- Dimensions
- Creation date
- Last edited date
- Created by
- Design status
- Favourite indicator

Support:

- Grid view
- List view
- Search
- Filters
- Sorting
- Pagination
- Folders
- Favourites
- Bulk selection

Actions:

- Preview
- Open editor
- Duplicate
- Rename
- Download
- Copy caption
- Generate similar
- Resize
- Share
- Archive
- Delete with confirmation

Design statuses:

- Draft
- Generating
- Generated
- Pending Approval
- Approved
- Scheduled
- Published
- Failed
- Archived

Show published status only when publication has actually
been confirmed or appropriately recorded.

==================================================
24. MARKETING CAMPAIGNS AND CONTENT CALENDAR
==================================================

Create a marketing campaign management feature.

Allow owners to create campaigns such as:

- Ramadan Special
- Eid Deals
- Weekend Promotion
- New Menu Launch
- Family Combo Campaign
- Student Discount
- Happy Hour
- Birthday Promotion

Campaign information:

- Campaign name
- Description
- Start date
- End date
- Selected products
- Discount details
- Associated designs
- Captions
- Target platforms
- Budget
- Responsible employee
- Approval status

Create a content calendar with:

- Monthly view
- Weekly view
- Upcoming posts
- Scheduled reminders
- Drafted content
- Approved content
- Published content

Support campaign reminders independent of direct
social media publishing.

Prepare compatible integration points for the future
Phase 07 marketing automation system.

==================================================
25. DOWNLOAD AND SHARING
==================================================

Support downloading designs as:

- PNG
- JPEG
- WEBP
- PDF

Provide:

- High-resolution export
- Transparent background where applicable
- Custom export dimensions
- Quality selection
- Multiple design download
- ZIP download
- Print-ready export

Allow:

- Copy generated caption
- Native device sharing where supported
- WhatsApp sharing
- Download for Instagram
- Download for Facebook
- Download for TikTok
- Copy authorized share link

Where direct publishing APIs are implemented, require
appropriate account authorization and explicit user
confirmation.

Do not claim successful publishing without actual
platform confirmation.

If publishing credentials or platform approvals are
unavailable, provide functional download and manual
sharing workflows.

==================================================
26. CLOUDINARY STORAGE
==================================================

Integrate with the existing Cloudinary configuration.

Inspect existing storage services before implementing
new functionality.

Store:

- Original marketing source assets
- AI-generated images
- Generated backgrounds
- Design thumbnails
- Brand Kit assets
- Editable design references
- Exported advertisements

Use restaurant-specific storage isolation.

Maintain private or authenticated access for unpublished
designs and associated source files.

Use controlled sharing for published promotional assets.

Never expose Cloudinary API secrets.

Implement:

- Upload validation
- File size limits
- File type validation
- Upload progress
- Retry handling
- Storage error handling
- Safe deletion
- Orphaned asset cleanup

Deleting a marketing design must never delete the
original menu product image.

==================================================
27. AI USAGE AND COST MANAGEMENT
==================================================

Create an AI Usage dashboard.

Display:

- Total generated images
- Total generated captions
- Successful generations
- Failed generations
- Provider usage
- Estimated generation costs
- Monthly usage
- Remaining application quota
- Current spending limit
- Generation history

Track:

- Provider
- Model
- Requested image quality
- Image dimensions
- Number of variations
- Generation timestamp
- Responsible user
- Relevant provider usage information

Use verified provider pricing or configurable pricing
information for estimates.

Do not hardcode outdated pricing assumptions.

Clearly label estimated and actual costs separately.

Allow restaurant owners to configure:

- Daily generation limit
- Monthly generation limit
- Maximum spending limit
- Allowed providers
- Allowed image quality
- Allowed employee roles

Prevent unauthorized or accidental excessive API usage.

Handle simultaneous generation requests safely.

==================================================
28. AI GENERATION LOADING EXPERIENCE
==================================================

Create an attractive generation progress interface.

Display relevant processing stages:

- Preparing product details
- Creating visual concept
- Generating background
- Processing food image
- Applying restaurant branding
- Adding product information
- Preparing design preview

Use:

- Existing loading animations
- Skeleton previews
- Subtle shimmer effects
- Animated progress indicators
- Clear status messages
- Cancel controls where supported

Use actual job states.

Do not display fabricated progress percentages.

Allow users to navigate elsewhere while supported
generation jobs continue.

Provide notifications when a design is ready.

Persist generation jobs and their statuses.

Handle generation retries without unnecessary duplicate
provider charges.

Ensure compatibility with Vercel's serverless architecture.

==================================================
29. ROLE-BASED MARKETING PERMISSIONS
==================================================

Integrate with existing Team & Roles management.

Add an optional Marketing Manager role using the existing
role and permissions architecture.

OWNER

- Complete marketing access.
- Configure providers.
- Configure budgets.
- Generate advertisements.
- Manage templates.
- Approve designs.
- Manage campaigns.
- Review usage.

MARKETING MANAGER

- Generate authorized designs.
- Edit advertisements.
- Create campaigns.
- Manage approved templates.
- Submit designs for approval.

RESTAURANT MANAGER

- View authorized designs.
- Create permitted promotions.
- Approve campaigns where authorized.

OTHER STAFF

- No unrestricted marketing or AI spending access.

Provide granular permissions for:

- View marketing studio
- Generate AI images
- Generate captions
- Edit designs
- Delete designs
- Export designs
- Approve advertisements
- Publish advertisements
- Manage templates
- View AI costs
- Manage provider configuration
- View profitability recommendations

Enforce permissions on all server-side endpoints.

==================================================
30. COMPLETE DEMO SYSTEM INTEGRATION
==================================================

Extend the existing Phase 02.5 Demo Workspace.

Generate realistic demo marketing records.

Include:

- At least 30 sample advertisement designs
- Editable design templates
- Dish advertisements
- Combo deal advertisements
- Discount advertisements
- Festival advertisements
- Sample captions
- English captions
- Urdu captions
- Roman Urdu captions
- Brand Kit configuration
- Campaigns
- Scheduled content
- Generation history
- Approval history
- Simulated AI usage

Use local or appropriately licensed sample assets and
deterministic template rendering for default demo content.

Default demo generation must not consume paid AI credits.

Provide clearly identified simulated provider responses
for demo testing.

Allow separately authorized live AI testing with explicit
cost confirmation.

Add one-click testing scenarios:

- Generate Burger Advertisement
- Generate Pizza Advertisement
- Generate Combo Deal Advertisement
- Generate Weekend Offer
- Generate Ramadan Advertisement
- Generate Urdu Advertisement
- Create Discount Campaign
- Low Profit Promotion Warning
- Generate Multiple Variations
- Resize Instagram Post to Story
- AI Provider Failure
- Monthly Usage Limit Reached
- Pending Design Approval

Extend existing demo reset and regeneration functionality.

Never modify real restaurant marketing data during demo
operations.

==================================================
31. BACKUP AND RESTORE INTEGRATION
==================================================

Extend the existing backup and restore system.

Include:

- Marketing designs
- Editable canvas data
- Generated image files
- Backgrounds
- Templates
- Brand Kit
- Campaigns
- Captions
- Design folders
- Calendar entries
- Scheduling preferences
- Approval history
- Generation history
- Marketing settings
- Usage records

Support applicable existing backup modes:

- Complete encrypted backup
- JSON backup
- ZIP backup including applicable files
- Selective restore
- Merge restore
- Complete restore
- Authorized owner migration

Do not include:

- Provider API keys
- Cloudinary secrets
- Social media access tokens
- Authentication credentials

During authorized owner migration, preserve marketing
designs and their editable layers.

Require reauthorization of external provider and social
media integrations.

Existing automatic generation and publishing schedules
must remain inactive until appropriately verified by
the destination owner.

==================================================
32. RESPONSIVE DESIGN AND ANIMATIONS
==================================================

DESKTOP

- Professional multi-panel workspace.
- Large editable canvas.
- Accessible editing tools.
- Design comparison gallery.

TABLET

- Collapsible side panels.
- Touch-friendly element controls.
- Responsive canvas.
- Gesture support where appropriate.

MOBILE

- Full-width canvas preview.
- Bottom editing toolbar.
- Expandable properties panel.
- Touch-friendly controls.
- Accessible generation and download buttons.

Implement professional animations:

- Design card entrance
- Template hover previews
- Generation progress
- Image reveal
- Smooth panel transitions
- Canvas zoom
- Button feedback
- Design saving confirmation
- Export completion animation

Respect reduced-motion preferences.

Ensure the floating AI Assistant does not cover editing
tools or primary actions.

==================================================
33. DATABASE AND APPLICATION SAFETY
==================================================

Use my existing technology stack:

- Next.js App Router
- React
- TypeScript
- Prisma
- Neon PostgreSQL
- Existing authentication
- Existing Cloudinary infrastructure
- Existing design system
- Existing real-time infrastructure

Create the minimum necessary tenant-scoped database
models and relationships.

Potential models may include:

- MarketingDesign
- MarketingAsset
- MarketingTemplate
- MarketingBrandKit
- MarketingCampaign
- MarketingCalendarEntry
- MarketingGenerationJob
- MarketingUsage
- MarketingSettings

Adapt these to the existing architecture.

IMPORTANT DATABASE HISTORY

Previous development phases experienced missing database
tables after new features were implemented.

Prevent this issue from happening again.

Inspect the existing database schema management approach.

Prepare all required schema changes and a reviewed SQL
preview.

Provide clear database synchronization instructions,
including any Prisma generation steps.

Verify the new tables exist in the isolated test database
before claiming successful implementation.

Never:

- Reset the production database.
- Delete existing restaurant information.
- Drop unrelated tables.
- Use prisma db push --accept-data-loss.
- Expose Prisma Client to browser components.
- Expose API secrets.
- Modify production data without permission.

Do not apply production database changes without explicit
authorization.

==================================================
34. COMPLETE TESTING
==================================================

Write automated tests for:

- Product information retrieval
- Combo information retrieval
- Provider configuration
- Image generation requests
- Caption generation
- Price calculations
- Discount calculations
- Profitability calculations
- Design saving
- Design restoration
- Editable canvas restoration
- QR code generation
- Export dimensions
- Urdu text rendering
- Tenant isolation
- AI usage limits
- Duplicate generation requests
- Provider error handling
- Permission enforcement
- Demo generation
- Backup and restore

Perform practical browser testing.

Test this complete workflow:

1. Sign in as restaurant owner.
2. Open Menu & Combos.
3. Select an existing dish.
4. Click Generate AI Post.
5. Verify automatic product information.
6. Select Instagram Square.
7. Select a professional visual style.
8. Select an available provider.
9. Preview generation requirements and costs.
10. Generate design variations using sandbox responses
    or an explicitly authorized live provider test.
11. Select a generated design.
12. Change the headline.
13. Modify the background.
14. Reposition the restaurant logo.
15. Add a price badge.
16. Add an ordering QR code.
17. Generate a Roman Urdu caption.
18. Save the design.
19. Close and reopen the editor.
20. Verify editable elements are preserved.
21. Export PNG and PDF.
22. Verify exact export dimensions.
23. Decode the exported QR code.
24. Resize for WhatsApp Status.
25. Add the design to a campaign.
26. Verify backup and restore.

Test multiple product names, long restaurant names,
large prices, Urdu text and different aspect ratios.

Run applicable project checks:

pnpm exec prisma validate
pnpm exec prisma generate
pnpm exec tsc --noEmit
pnpm lint
pnpm build

Fix discovered errors and rerun affected tests.

Do not claim live AI integration is verified unless an
actual authorized provider request was successfully tested.

==================================================
35. IMPLEMENTATION TRACKING
==================================================

Create or update:

- DEVELOPMENT_ROADMAP.md
- PHASE_04_5_PROGRESS.md
- MARKETING_STUDIO_ARCHITECTURE.md
- AI_PROVIDER_SETUP.md
- MARKETING_TESTING_GUIDE.md

Implement in the following internal stages:

04.5-A
Existing application audit and database architecture.

04.5-B
Marketing Studio UI and product integration.

04.5-C
AI provider and caption generation integration.

04.5-D
Interactive design editor and template library.

04.5-E
Brand Kit, image processing and export system.

04.5-F
Campaigns, recommendations and automation.

04.5-G
Permissions, AI usage and cost management.

04.5-H
Demo Workspace and backup integration.

04.5-I
Complete practical testing and optimization.

Track each requirement using:

- Pending
- In Progress
- Implemented
- Tested
- Verified
- Blocked

Continue through all internal stages without requesting
routine confirmation between them.

If AI credentials are unavailable, continue implementing
and testing all independent functionality using isolated
provider adapters.

==================================================
36. FINAL IMPLEMENTATION REPORT
==================================================

Provide a comprehensive final report including:

1. Features implemented.
2. Files created and modified.
3. Database schema changes.
4. Required environment variables.
5. OpenAI configuration instructions.
6. Google Gemini configuration instructions.
7. AI provider selection instructions.
8. Cloudinary integration.
9. Design editor functionality.
10. Template library coverage.
11. Image generation workflow.
12. AI usage and estimated cost tracking.
13. Demo Workspace integration.
14. Backup and restore integration.
15. Automated test results.
16. Browser testing results.
17. Actual live provider testing status.
18. Required database synchronization steps.
19. Remaining limitations.
20. Step-by-step owner usage guide.

Document all missing credentials, external dependencies
and unverified functionality honestly.

==================================================
FINAL INSTRUCTIONS
==================================================

Implement the complete Phase 04.5 AI Marketing Studio.

This must be a genuinely functional feature integrated
with my existing Digital Restaurant software.

Prioritize professional visual quality, editable designs,
accurate business information and ease of use.

Preserve all existing application features, original
design layouts and restaurant data.

Do not stop after creating an implementation plan.

Do not create non-functional buttons or fake AI responses
outside clearly identified demo mode.

Do not initiate paid AI generation without authorization.

Do not publish advertisements automatically.

Do not commit, push, switch branches or deploy without
my explicit permission.

Complete Phase 04.5 only.

Do not automatically begin Phase 05.

Wait for my review after implementation.