AI Assistant Capabilities

• Integrate a comprehensive AI Assistant capable of answering queries in English, Urdu, and Roman Urdu regarding all restaurant operations.

• Table Operations: Provide real-time status of tables (occupied, available, cleaning, reserved), total table count, and generate specific QR codes or direct links for any table upon request (e.g., T-09, VIP-1).

• Staff & Roles: Provide details on active staff, waiter assignments, names, phone numbers, and instructions/roles for adding new team members.

• Orders & Deliveries: Monitor active orders, stock status (in-stock vs. out-of-stock), delivery status, and generate delivery QR codes or links.

• Financials & Customers: Retrieve payment summaries, search customer records by name, phone, or email to provide detailed history, and handle bookings/waitlists along with their respective QR codes/links.

• Feedback & Reviews: Provide insights on guest reviews and supply review QR codes or links.

• Fallback Behavior: If a query is outside the scope of the restaurant software or data, the assistant must return a polite default message stating it cannot assist with that request.

Default UI Views

• Live Floor Map: Ensure the interface defaults to the 'Cards' view upon navigation or refresh instead of the visual map layout.

• Floor Plan: Ensure the interface defaults to the 'Cards' view upon navigation or refresh.
Delivery Details Modal Scrolling

• The delivery details popup/modal must include vertical scrolling (scrollable container) to prevent content overflow when displaying long histories or detailed timelines.

• Ensure all sections—including internal notes, status timelines, and live chat—remain accessible without requiring manual browser zoom adjustments.

Orders View & Layout Customization

• The 'Orders' section must support both 'Card' and 'List' view formats.

• Card View: By default, display two cards per row (at least 2 per page). Allow users to adjust the layout to display up to three or four cards per row as needed.

• List View: Provide a compact, linear list view alternative for detailed scanning.

• Ensure smooth switching between these view modes to accommodate different operational needs.

Global Header Search Bar

• Placement: Integrate into the top header, replacing the current 'Clock In' button.

• Keyboard Shortcuts: Triggerable via `Ctrl+K` and `Ctrl+/`.

• Search Scope: Universal search covering table numbers, customer names, table orders, and delivery orders to provide comprehensive results.

• Header Layout: Maintain the Owner badge, dark mode toggle, notification bell, and Tools menu while relocating the 'Clock In' action into the Tools menu.