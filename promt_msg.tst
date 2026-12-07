# TableOS — Complete Customer-Facing Online Food Delivery Module

Build a complete customer-facing Online Food Delivery module, following the same architectural concept and quality as the existing Table Booking module.

IMPORTANT: I do not want just a Delivery Management dashboard. I want customers to be able to browse the restaurant menu, add food to their cart, enter their delivery address, place orders and track deliveries through a dedicated public-facing ordering experience.

## 1. Dedicated Public Delivery Page

Create a dedicated customer-facing delivery page.

Suggested route:
`/delivery`

The page should include:

- Restaurant branding and logo
- Restaurant name and information
- Delivery availability status
- Estimated delivery time
- Food categories
- Search functionality
- Featured food items
- Food item images
- Item descriptions and prices
- Add to Cart buttons
- Cart indicator

Use the existing restaurant menu and categories. Do not create a separate duplicate menu system.

## 2. Food Selection & Cart

Allow customers to:

- Browse food categories.
- View food item details.
- Select item quantities.
- Add items to cart.
- Remove items.
- Increase/decrease quantities.
- Select available food variations and add-ons.
- Add special instructions for individual items.

Calculate automatically:

- Subtotal
- Item add-ons
- Discounts
- Delivery Fee
- Grand Total

## 3. Customer Checkout

Create a beautiful checkout experience.

Required customer information:

- Full Name
- Phone Number
- Delivery Address
- House Number
- Street
- Area
- City
- Delivery Instructions

Include a sample delivery address for testing:

House 25, Street 4, Model Town, Gujrat, Punjab, Pakistan.

Do not hardcode this address as a real customer. Use it only as optional fictional demo data.

## 4. Delivery Charges

Integrate configurable delivery settings from Workspace Settings.

Support:

- Default delivery fee
- Area-based delivery charges
- Minimum order amount
- Free delivery threshold
- Estimated delivery time
- Delivery availability

Allow restaurant owners to configure delivery charges.

## 5. Payment Methods

Support:

- Cash on Delivery
- Online Payment when a payment gateway is configured.

Do not display online payment as functional unless the gateway is actually configured.

## 6. Order Confirmation

After successful order placement:

- Generate a unique order number.
- Display order confirmation.
- Show complete order summary.
- Show customer details.
- Show payment method.
- Show estimated delivery time.
- Provide a dedicated order tracking link.

## 7. Customer Order Tracking

Create a separate tracking page.

Suggested route:
`/delivery/track/[orderId]`

Show a live-updating delivery timeline:

1. Order Placed
2. Confirmed
3. Preparing
4. Ready for Pickup
5. Rider Assigned
6. Picked Up
7. On the Way
8. Delivered

Also support Cancelled and Failed statuses.

Display rider information when assigned:

- Rider Name
- Rider Phone
- Vehicle Type

Use real application data. Do not create fake live tracking or GPS functionality.

## 8. Admin Integration

Connect customer delivery orders to the existing:

- Orders Management
- Kitchen Display
- Delivery Management
- Rider Management
- Payments

When a customer places an order:

1. Create an actual order in the existing database.
2. Mark its order type as Delivery.
3. Make it visible in Orders Management.
4. Send it to the Kitchen Display workflow.
5. Create the associated delivery record.
6. Allow staff to assign a rider.
7. Update customer tracking as delivery status changes.

Ensure all statuses remain synchronized.

## 9. Multi-Tenant Support

Every public delivery page must belong to the correct restaurant workspace.

Use an appropriate restaurant slug or existing workspace identifier.

Suggested route:
`/delivery/[restaurantSlug]`

If the existing application has a public restaurant routing convention, follow it instead of creating conflicting routes.

Customers must never access another restaurant's menu, orders or customer information.

## 10. Design Requirements

Follow the design quality of the existing Table Booking module.

The delivery page should feel like a premium restaurant ordering website.

- Clean and modern layout
- Attractive food cards
- High-quality food imagery
- Responsive mobile-first design
- Professional cart and checkout
- Smooth interactions
- Consistent typography
- Proper loading and empty states

Important: The public ordering page should follow the restaurant's configured branding and public-facing design, not blindly inherit the admin dashboard's theme.

## 11. Database & Security

Inspect existing Prisma models before making changes.

Reuse existing:

- Workspace
- Restaurant
- Menu
- Menu Categories
- Menu Items
- Customers
- Orders
- Payments

Create only the necessary additional models and relationships.

Implement proper input validation, server-side price calculations, order ownership checks and secure tracking access.

Never trust prices or totals submitted directly by the customer.

Prevent duplicate order submissions.

## 12. Final Testing

Test the complete customer journey:

1. Open public delivery page.
2. Browse menu.
3. Add food items.
4. Update cart.
5. Enter customer information.
6. Select Cash on Delivery.
7. Place order.
8. Confirm order in admin dashboard.
9. Verify order in Kitchen Display.
10. Assign delivery rider.
11. Update delivery status.
12. Verify customer tracking page.

Do not break existing Table Booking, POS, Orders or Kitchen functionality.

FINAL GOAL:

TableOS must support two separate customer-facing experiences:

- Table Booking — customers reserve restaurant tables.
- Online Delivery — customers order food for home delivery.

Both must integrate with the same restaurant workspace and existing management infrastructure.Online Food Delivery

