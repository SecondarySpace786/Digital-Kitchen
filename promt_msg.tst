Issue: Auto-Refresh Functionality Not Working

Problem Description: The table status updates (Available, Occupied, Cleaning, etc.) do not reflect in real-time across the application. When an order is booked, cancelled, or completed, the table status remains unchanged on the UI until a manual refresh is triggered (either by clicking the 'Refresh' button or reloading the page).

Expected Behavior: The application should automatically sync and update state changes across all pages and sections without requiring manual intervention. We need a reliable mechanism (such as WebSockets, server-sent events, or an effective polling interval) that updates the UI within milliseconds of any backend state change.

Requirements for Developer (Anti Gravity):

1. Investigate and fix the current 5-second auto-refresh logic to ensure it operates reliably.

2. Implement real-time or near-real-time state synchronization across all modules and sections of the software.

3. Ensure that any change in table status immediately reflects on the dashboard and operational views without forcing the user to manually click refresh.

Default View State

Ensure that upon opening the 'Tables & QR Codes' section, it displays the 'Cards' view by default instead of defaulting directly to the Floor Map edit mode.

Floor Map Default Mode

• When navigating to the Floor Map, it should default to 'Live View' where editing is locked.

• Enable 'Edit Layout' only upon clicking a specific action button (e.g., 'Edit Layout' toggle), preventing accidental changes during daily operations.
Custom Zoom Limit

• Remove the minimum zoom restriction (currently at 40%) so users can freely zoom in or out to any percentage (e.g., from 10% up to maximum).
Reserved Status on Floor Map

• Add the 'Reserved' status indicator to the floor map view so it is consistent with the card view.
Reserved Status in Legend

• Add 'Reserved' to the status legend bar at the top of the floor map view along with its designated color indicator.
QR Code Live Status Validation

• Upon QR code scan, the system must check the table's live status before opening the order interface.

• If the table is already 'Occupied' or 'Reserved', prevent ordering and display a clear warning message to the customer indicating the table is unavailable.
Real-Time Waiter Call Synchronization

• The 'open waiter calls' counter must update dynamically in real time without requiring a manual page refresh.

• Calls should increment immediately when a customer submits a request (e.g., call waiter, water, cutlery, or bill).

• Calls must automatically remove from the counter as soon as they are marked complete or resolved.
Universal Real-Time Sync

• All data synchronization and state updates across the entire application must occur automatically in real time (within 2-3 seconds).

• Eliminate the need for manual button refreshes or page reloads for updates to reflect accurately.